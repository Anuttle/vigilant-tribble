import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { defineEra } from '../src/eras/defineEra.js';
import { modern } from '../src/eras/modern/index.js';
import { PARTS } from './health/shared.js';

test('the long health checks cover every era', async () => {
  const files = (await readdir(new URL('./health/', import.meta.url))).filter((f) => f.endsWith('.test.js'));
  assert.equal(files.length, PARTS);
});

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
