import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apm } from '../src/apm.js';
test('compteur d’actions par minute', () => {
  apm.reset(); assert.equal(apm.now, 0);
  for (let s = 0; s < 120; s++) { if (s < 60) { apm.act(); apm.act(); } apm.tick(1); }
  assert.ok(apm.now <= 2); assert.equal(apm.avg, 60); assert.ok(apm.peak >= 118 && apm.peak <= 122); assert.equal(apm.total, 120);
});
