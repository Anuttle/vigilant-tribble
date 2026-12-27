import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, loadTerrain } from '../src/maps/index.js';
import { StreetNetwork } from '../src/maps/streets.js';
import { getEra } from '../src/eras/index.js';
import { createGame } from '../src/game.js';

for (const [id, map] of Object.entries(MAPS)) {
  const { width: w, depth: d } = map;
  const land = await loadTerrain(id);
  const streets = new StreetNetwork(land.streets);
  const cell = ([x, y]) => Math.floor(y - 50 + d / 2) * w + Math.floor(x - 50 + w / 2);
  const grid = ([x, y]) => [x - 50 + w / 2, y - 50 + d / 2];
  const structures = [...Object.values(map.places), ...map.homes].filter((p) => p.structure);

  test(`${id}: the block grid unpacks to the size it claims`, () => {
    for (const layer of ['ground', 'surface', 'building', 'deck']) assert.equal(land[layer].length, w * d, layer);
    assert.ok(land.ground.every((h) => h >= -8 && h < 120));
    const highest = land.building.reduce((a, b) => Math.max(a, b), 0);
    assert.ok(land.buildings.length >= (highest + 1) * 3);
  });

  test(`${id}: every place is on dry land with a door out of doors`, () => {
    for (const p of structures) {
      const door = cell(p.structure.door);
      assert.equal(land.building[door], 0, `door of ${p.name ?? p.structure.id} is inside a wall`);
      assert.notEqual(land.surface[door], 0, `door of ${p.name ?? p.structure.id} is in the water`);
    }
    const open = [...Object.values(map.places).filter((p) => !p.structure).map((p) => [p.x, p.y]), ...map.lots];
    for (const p of open) {
      assert.equal(land.building[cell(p)], 0);
      assert.notEqual(land.surface[cell(p)], 0);
    }
  });

  test(`${id}: streets connect every door, and hardly ever cross a wall`, () => {
    const doors = structures.map((p) => grid(p.structure.door));
    let metres = 0;
    let walls = 0;
    for (const to of doors) {
      const path = streets.route(...doors[0], ...to);
      assert.deepEqual(path.at(-1), to);
      if (to !== doors[0] && Math.hypot(to[0] - doors[0][0], to[1] - doors[0][1]) > 150) assert.ok(path.length > 3, 'took a real route');
      for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1], path[i]];
        const n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]));
        for (let k = 0; k < n; k++) {
          metres++;
          if (land.building[Math.floor(a[1] + ((b[1] - a[1]) * k) / n) * w + Math.floor(a[0] + ((b[0] - a[0]) * k) / n)]) walls++;
        }
      }
    }
    assert.ok(walls / metres < 0.02, `${walls} of ${metres} m inside buildings`);
  });

  test(`${id}: families live in real buildings and keep them`, () => {
    const { world, sim } = createGame({ eraId: id, seed: 'real' });
    const homes = [...world.locations.values()].filter((l) => l.type === 'home');
    assert.ok(homes.length > 0 && homes.every((h) => h.structure));
    assert.equal(new Set(homes.map((h) => h.structure.id)).size, homes.length, 'no building is shared by accident');
    sim.runDays(5);
    for (const h of homes) if (world.locations.has(h.id)) assert.equal(world.locations.get(h.id).storeys ?? 1, h.storeys ?? 1);
    assert.ok(getEra(id).map.credits.length, 'map sources are credited');
  });
}
