import test from 'node:test';
import assert from 'node:assert/strict';
import { bundle } from '../tools/bundle.js';

test('the single-file build embeds every module it imports', async () => {
  const html = await bundle({ film: 'medieval' });
  const embedded = new Set([...html.matchAll(/data-module="([^"]+)"/g)].map((m) => `lifelines/${m[1]}`));
  const imported = [...html.matchAll(/(?:from|import)\s*\(?\s*['"](lifelines\/[^'"]+)['"]/g)].map((m) => m[1]);
  assert.ok(imported.length > 100);
  for (const spec of imported) assert.ok(embedded.has(spec), `${spec} is missing`);
  // Nothing may still point at a local file.
  assert.doesNotMatch(html, /(?:from|import\()\s*['"]\.{1,2}\//);
  assert.doesNotMatch(html, /<(?:script|link)[^>]+(?:src|href)="(?!https:)[^"]*\.(?:js|css)"/);
});
