import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../src/maps/index.js';
import { loadRegion, region, towns } from '../src/maps/region.js';

const layers = await loadRegion();
const { width: w, depth: d } = region;
const at = (layer, x, y) => layers[layer][Math.floor(y) * w + Math.floor(x)];

test('region: every layer unpacks to the size it claims', () => {
  for (const [name, layer] of Object.entries(layers)) assert.equal(layer.length, w * d, name);
  assert.ok(layers.surface.every((s) => s <= 8));
  assert.ok(layers.height.every((h) => h >= 1 && h < 120));
});

test('region: all twelve states are there, each under its own name', () => {
  assert.equal(region.states.length, 12);
  for (const s of region.states) assert.equal(at('state', ...s.at), s.code, s.name);
  assert.equal(region.lakes.length, 5);
  for (const l of region.lakes) assert.equal(at('surface', ...l.at), 0, `${l.name} is water`);
});

test('region: every town stands in its own state', () => {
  assert.equal(towns().length, Object.keys(MAPS).length);
  for (const t of towns()) {
    const { code } = region.states.find((s) => s.name === t.region);
    let near = false;
    // River towns sit on the border itself, so look a few kilometres around.
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) near ||= at('state', t.x + i, t.y + j) === code;
    assert.ok(near, `${t.name} is in ${t.region}`);
  }
});

test('region: towns and cities are placed by the same projection', () => {
  let compared = 0;
  for (const t of towns()) {
    const city = region.cities.find(([name, x, y]) => name === t.name && Math.hypot(x - t.x, y - t.y) < 60);
    if (!city) continue;
    compared++;
    assert.ok(Math.hypot(city[1] - t.x, city[2] - t.y) < 8, `${t.name} is ${Math.hypot(city[1] - t.x, city[2] - t.y)} blocks off`);
  }
  assert.ok(compared >= 6);
});

test('region: every state has a town to visit', () => {
  assert.deepEqual([...new Set(towns().map((t) => t.region))].sort(), region.states.map((s) => s.name).sort());
});
