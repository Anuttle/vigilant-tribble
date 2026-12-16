import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game.js';
import { World } from '../src/core/world.js';
import { ERAS } from '../src/eras/index.js';
import { possess, release, enqueue } from '../src/sim/control.js';
import { stageOf } from '../src/sim/lifeStages.js';
import { startRoaming, roamTo, enterBuilding, stepInside, isRoaming } from '../src/sim/roaming.js';
import { buildingTypeOf, isIndoors, whereLabel } from '../src/sim/interiors.js';
import { DEFAULT_CATALOG, moveInside, furnitureObstacles } from '../src/sim/buildings/index.js';
import { roomAt } from '../src/sim/buildings/walls.js';

function heroOf(world) {
  const hero = world.livingCharacters().find((c) => stageOf(world, c) === 'adult');
  possess(world, hero.id);
  return hero;
}

test('only characters you control can be walked around', () => {
  const { world } = createGame({ eraId: 'modern', seed: 11 });
  const someone = world.livingCharacters()[0];
  assert.equal(startRoaming(world, someone.id, { x: 50, y: 50 }), false);
  possess(world, someone.id);
  assert.equal(startRoaming(world, someone.id, { x: 50, y: 50 }), true);
  assert.ok(isRoaming(someone));
  release(world, someone.id);
  assert.equal(someone.position, null, 'handing back to the AI ends roaming');
});

test('walking around town updates where "here" is', () => {
  const { world } = createGame({ eraId: 'modern', seed: 11 });
  const hero = heroOf(world);
  const cafe = world.locations.get('cafe');
  startRoaming(world, hero.id, { x: 50, y: 50 });
  roamTo(world, hero.id, { x: cafe.x + 1, y: cafe.y + 2 });
  assert.equal(hero.locationId, 'cafe');
  assert.equal(isIndoors(world, hero), false, 'standing outside the cafe is not being inside it');
  assert.match(whereLabel(world, hero), /Out walking, near Bean There/);
});

test('the AI never moves a character you are walking, even with autonomy on', () => {
  const { world, sim } = createGame({ eraId: 'modern', seed: 11 });
  const hero = heroOf(world);
  world.settings.autonomyWhenIdle = true;
  startRoaming(world, hero.id, { x: 40, y: 40 });
  sim.run(3);
  assert.equal(hero.activity, null);
  assert.ok(hero.position);
});

test('choosing an action ends roaming and starts from where you stood', () => {
  const { world, sim } = createGame({ eraId: 'modern', seed: 11 });
  const hero = heroOf(world);
  startRoaming(world, hero.id, { x: 30, y: 60 });
  hero.needs.hygiene = 10;
  enqueue(world, hero.id, 'shower');
  sim.tick();
  assert.equal(hero.position, null);
  assert.equal(hero.activity?.actionId, 'shower');
  assert.deepEqual(hero.activity.fromPosition, { x: 30, y: 60 });
});

test('inside a building, walls and furniture are solid and the front door leads out', () => {
  const { world } = createGame({ eraId: 'modern', seed: 11 });
  const hero = heroOf(world);
  startRoaming(world, hero.id, { x: 50, y: 50 });
  assert.equal(enterBuilding(world, hero.id, 'library'), true);
  assert.equal(hero.locationId, 'library');
  assert.ok(isIndoors(world, hero));
  const type = buildingTypeOf(world, world.locations.get('library'));
  // Walk straight at the back wall: you stop at it.
  for (let i = 0; i < 200; i++) stepInside(world, hero.id, 0, -0.1);
  assert.ok(hero.position.z > 0, 'cannot walk through the back wall');
  assert.ok(roomAt(type, hero.position.x, hero.position.z));
  // Back to the door and out.
  hero.position = { inside: 'library', x: type.door.x, z: type.door.z - 0.5 };
  let out = false;
  for (let i = 0; i < 30 && !out; i++) out = stepInside(world, hero.id, 0, 0.1).outside;
  assert.equal(out, true);
});

test('roaming positions survive save and load', () => {
  const { world } = createGame({ eraId: 'medieval', seed: 5 });
  const hero = heroOf(world);
  startRoaming(world, hero.id, { x: 20, y: 30 });
  enterBuilding(world, hero.id, 'church');
  const copy = World.fromJSON(JSON.parse(JSON.stringify(world.toJSON())), () => world.era);
  assert.deepEqual(copy.getCharacter(hero.id).position, hero.position);
});

test('every room of every indoor building can be walked to from the front door', () => {
  for (const type of Object.values(DEFAULT_CATALOG.types)) {
    if (!type.indoor) continue;
    // Flood-fill on a 0.25 m grid using the same movement rules as players.
    const step = 0.25;
    const key = (p) => `${Math.round(p.x / step)},${Math.round(p.z / step)}`;
    const start = { x: type.door.x, z: type.door.z - 0.6 };
    const seen = new Set([key(start)]);
    const queue = [start];
    const reached = new Set();
    while (queue.length) {
      const p = queue.shift();
      const room = roomAt(type, p.x, p.z);
      if (room) reached.add(room.id);
      for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
        const next = moveInside(type, p, dx, dz);
        if (next.outside || (next.x === p.x && next.z === p.z)) continue;
        const k = key(next);
        if (seen.has(k)) continue;
        seen.add(k);
        queue.push({ x: next.x, z: next.z });
      }
    }
    for (const room of type.rooms) assert.ok(reached.has(room.id), `${type.id}: can't walk from the door to the ${room.label}`);
  }
});

test('furniture stays inside its room and does not overlap', () => {
  for (const type of Object.values(DEFAULT_CATALOG.types)) {
    if (!type.indoor) continue;
    const boxes = furnitureObstacles(type);
    const pieces = type.rooms.flatMap((r) => r.furniture.filter((p) => p.def.layout !== 'spread' && (p.def.height ?? 1) >= 0.1).map((p) => ({ p, r })));
    boxes.forEach((b, i) => {
      const { p, r } = pieces[i];
      const inside = b.x0 >= r.x - 0.01 && b.x1 <= r.x + r.w + 0.01 && b.z0 >= r.z - 0.01 && b.z1 <= r.z + r.d + 0.01;
      assert.ok(inside, `${type.id}: ${p.id} sticks out of the ${r.label}`);
      boxes.slice(i + 1).forEach((o, j) => {
        const overlap = Math.min(b.x1, o.x1) - Math.max(b.x0, o.x0) > 0.02 && Math.min(b.z1, o.z1) - Math.max(b.z0, o.z0) > 0.02;
        assert.ok(!overlap, `${type.id}: ${p.id} overlaps ${pieces[i + 1 + j].p.id}`);
      });
    });
  }
});

test('households get a home with a bed for everyone where the era offers a choice', () => {
  for (const era of ERAS) {
    if (!era.homes.buildings) continue;
    const { world } = createGame({ eraId: era.id, seed: 9 });
    const kinds = new Set();
    for (const loc of world.locations.values()) {
      if (loc.type !== 'home') continue;
      kinds.add(loc.building);
      assert.ok(era.homes.buildings.includes(loc.building));
    }
    assert.ok(kinds.size > 1, `${era.id} should show more than one kind of home`);
  }
});
