import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, PRESETS, applyPreset, bind, conflicts, keyOf, normKey, visibleActions, globalAction, RESERVED } from '../src/keys.js';

test('aucun profil ne contient de conflit', () => {
  for (const p of Object.keys(PRESETS)) { applyPreset(p); for (const a of visibleActions()) assert.deepEqual(conflicts(a.id, keyOf(a.id)).map((x) => x.id), [], `${p} ${a.id}`); }
});
test('réaffecter une touche libère l’action qui l’occupait', () => {
  applyPreset('azerty');
  assert.deepEqual(bind('u.move', 'S').map((x) => x.id), ['u.stop']);
  assert.equal(keyOf('u.stop'), ''); assert.equal(keyOf('u.move'), 'S');
});
test('la même touche reste possible dans deux panneaux distincts', () => {
  applyPreset('azerty');
  assert.equal(conflicts('b.upAtk', 'L').length, 0);
});
test('les chiffres sont lus par position physique (AZERTY sans Maj)', () => {
  assert.equal(normKey({ key: '&', code: 'Digit1' }), 'Digit1');
  assert.equal(normKey({ key: 'é', code: 'Digit2', ctrlKey: true }), 'Ctrl+Digit2');
  assert.ok(RESERVED.test('Digit1')); assert.ok(!RESERVED.test('A'));
});
test('action globale retrouvée depuis la touche', () => { applyPreset('azerty'); assert.equal(globalAction('V'), 'cam.eye'); assert.equal(ACTIONS.length, new Set(ACTIONS.map((a) => a.id)).size); });
