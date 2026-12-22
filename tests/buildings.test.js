import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game.js';
import { ERAS } from '../src/eras/index.js';
import { buildCatalog } from '../src/sim/buildings/index.js';
import { buildingTypeOf, whereLabel } from '../src/sim/interiors.js';
import { startActivity } from '../src/sim/actions/engine.js';
import { stageOf } from '../src/sim/lifeStages.js';
import { homeOf } from '../src/sim/locations.js';

const f = (kind, x, z) => ({ kind, x, z });

test('the building catalog rejects broken floor plans', () => {
  assert.throws(() => buildCatalog({ bad: { rooms: [{ id: 'a', x: 0, z: 0, w: 4, d: 4, furniture: [f('hoverboard', 1, 1)] }] } }), /unknown furniture/);
  assert.throws(
    () => buildCatalog({ bad: { rooms: [{ id: 'a', x: 0, z: 0, w: 4, d: 4, entry: true }, { id: 'b', x: 2, z: 2, w: 4, d: 4 }] } }),
    /overlap/,
  );
  assert.throws(() => buildCatalog({ bad: { rooms: [{ id: 'a', x: 0, z: 0, w: 4, d: 4 }] } }), /entry room/);
});

test('every place in every era is a known building type with working job stations', () => {
  for (const era of ERAS) {
    const { world } = createGame({ eraId: era.id, seed: 3 });
    for (const loc of world.locations.values()) {
      const type = buildingTypeOf(world, loc);
      assert.notEqual(type.id, 'generic', `${era.id}/${loc.id} should have a real building type`);
    }
    for (const job of era.jobs) {
      if (job.trips) continue; // works out and about, not at a station
      const type = buildingTypeOf(world, world.locations.get(job.locationId));
      assert.ok(type.rooms.some((r) => r.furniture.some((p) => p.kind === job.station)), `${era.id}/${job.id} station`);
    }
  }
});

/** Put everyone at home and idle, so seats are free. */
function quietHome(eraId, seed = 4) {
  const game = createGame({ eraId, seed });
  for (const c of game.world.livingCharacters()) {
    c.activity = null;
    c.locationId = homeOf(game.world, c);
  }
  return game;
}

test('sleepers get beds, babies get the crib, and nobody shares a seat', () => {
  const { world } = quietHome('modern');
  const household = [...world.households.values()].find((h) =>
    h.memberIds.some((id) => stageOf(world, world.getCharacter(id)) === 'baby'),
  );
  assert.ok(household, 'a household with a baby');
  const members = household.memberIds.map((id) => world.getCharacter(id));
  for (const c of members) {
    c.needs.energy = 10;
    assert.equal(startActivity(world, c, world.era.actionsById.sleep).ok, true);
  }
  const type = buildingTypeOf(world, world.locations.get(household.homeId));
  const seats = new Set();
  for (const c of members) {
    const spot = c.activity.spot;
    assert.ok(spot?.furnitureId, `${c.firstName} found somewhere to sleep`);
    const piece = type.furnitureById[spot.furnitureId];
    assert.equal(piece.def.pose, 'lie');
    if (stageOf(world, c) === 'baby') assert.equal(piece.kind, 'crib');
    const key = `${spot.furnitureId}#${spot.seat}`;
    assert.ok(!seats.has(key), 'seats are never shared');
    seats.add(key);
  }
  assert.match(whereLabel(world, members[0]), /^Inside .+ · Bedroom|Kids/);
});

test('workers take their job station; customers never take staff seats', () => {
  const { world, sim } = createGame({ eraId: 'modern', seed: 8 });
  let workers = 0;
  let customers = 0;
  for (let i = 0; i < 6 * 24 * 3; i++) {
    sim.tick();
    for (const c of world.livingCharacters()) {
      const a = c.activity;
      if (a?.phase !== 'perform' || !a.spot?.furnitureId) continue;
      const type = buildingTypeOf(world, world.locations.get(c.locationId));
      const piece = type.furnitureById[a.spot.furnitureId];
      const staffSeat = piece.seats[a.spot.seat].staff;
      if (a.actionId === 'work') {
        workers++;
        assert.ok(staffSeat, `${c.firstName} works from a staff seat`);
      } else {
        customers++;
        assert.ok(!staffSeat, `${c.firstName} (${a.actionId}) is not behind the counter`);
      }
    }
  }
  assert.ok(workers > 50 && customers > 50);
  const dev = world.livingCharacters().find((c) => c.jobId === 'developer');
  if (dev) {
    dev.activity = null;
    dev.locationId = world.era.jobsById.developer.locationId;
    dev.lastWorkDay = -1;
    world.clock.minutes = Math.floor(world.clock.minutes / 1440 + 1) * 1440 + 10 * 60; // tomorrow 10:00
    while (![0, 1, 2, 3, 4].includes(world.clock.dayOfWeek)) world.clock.minutes += 1440;
    assert.equal(startActivity(world, dev, world.era.actionsById.work).ok, true);
    const type = buildingTypeOf(world, world.locations.get(dev.locationId));
    assert.equal(type.furnitureById[dev.activity.spot.furnitureId].kind, 'workDesk');
  }
});

test('spots survive save and load', () => {
  const { world, sim } = createGame({ eraId: 'medieval', seed: 2 });
  sim.runHours(30);
  const before = world.livingCharacters().map((c) => JSON.stringify(c.activity?.spot ?? null));
  const copy = world.constructor.fromJSON(JSON.parse(JSON.stringify(world.toJSON())), () => world.era);
  const after = copy.livingCharacters().map((c) => JSON.stringify(c.activity?.spot ?? null));
  assert.deepEqual(after, before);
  assert.ok(before.some((s) => s !== 'null'));
});
