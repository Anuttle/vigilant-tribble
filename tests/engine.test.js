import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Random } from '../src/core/random.js';
import { SimClock } from '../src/core/clock.js';
import { EventBus } from '../src/core/eventBus.js';
import { createGame, loadGame, saveGame } from '../src/game.js';

test('Random is deterministic for a given seed', () => {
  const a = new Random('seed');
  const b = new Random('seed');
  const seqA = Array.from({ length: 5 }, () => a.next());
  const seqB = Array.from({ length: 5 }, () => b.next());
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, Array.from({ length: 5 }, () => new Random('other').next()));
});

test('Random.int is inclusive and in range', () => {
  const rng = new Random(1);
  for (let i = 0; i < 500; i++) {
    const n = rng.int(2, 4);
    assert.ok(n >= 2 && n <= 4 && Number.isInteger(n));
  }
});

test('SimClock reports boundaries and wrapping hour windows', () => {
  const clock = new SimClock({ startYear: 2026, daysPerYear: 28, minutes: 23 * 60 + 50 });
  const crossed = clock.advance(10);
  assert.equal(crossed.newDay, true);
  assert.equal(clock.day, 1);
  assert.equal(clock.isWithin([22, 6]), true);
  assert.equal(clock.isWithin([9, 17]), false);
  assert.equal(clock.minutesUntilHour(1), 60);
});

test('EventBus delivers to typed and wildcard listeners, and unsubscribes', () => {
  const bus = new EventBus();
  const seen = [];
  const off = bus.on('x', (p) => seen.push(['x', p]));
  bus.on('*', (type, p) => seen.push(['*', type, p]));
  bus.emit('x', 1);
  off();
  bus.emit('x', 2);
  assert.deepEqual(seen, [['x', 1], ['*', 'x', 1], ['*', 'x', 2]]);
});

test('same seed produces the same world history', () => {
  const run = () => {
    const { world, sim } = createGame({ eraId: 'modern', seed: 42 });
    sim.runDays(3);
    return saveGame(world);
  };
  assert.equal(run(), run());
});

test('save → load → continue matches an uninterrupted run', () => {
  const a = createGame({ eraId: 'medieval', seed: 'save-test' });
  a.sim.runDays(2);
  const b = loadGame(saveGame(a.world));
  a.sim.runDays(2);
  b.sim.runDays(2);
  assert.equal(saveGame(b.world), saveGame(a.world));
});
