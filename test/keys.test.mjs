import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, PRESETS, applyPreset, bind, conflicts, held, keyOf, normKey, globalAction, RESERVED } from '../src/keys.js';
import { BUILDABLE, DEF } from '../src/config.js';

test('aucun profil ne contient de conflit', () => { for (const p of Object.keys(PRESETS)) { applyPreset(p); for (const a of ACTIONS) assert.deepEqual(conflicts(a.id, keyOf(a.id)).map((x) => x.id), [], `${p} ${a.id}`); } });
test('ZQSD déplace la vue, les flèches aussi', () => {
  applyPreset('azerty');
  for (const [k, a] of [['Z', 'up'], ['Q', 'left'], ['S', 'down'], ['D', 'right'], ['ArrowUp', 'up']]) assert.equal(globalAction(k), 'cam.' + a);
});
test('les bâtiments utilisent les touches à droite de ZQSD', () => {
  applyPreset('azerty');
  for (const a of ACTIONS.filter((a) => a.group === 'Construire' || a.group === 'Bâtiments')) assert.match(keyOf(a.id), /^[ERTYFGHJCVB]$/, a.id);
});
test('chaque bâtiment, unité et amélioration a son raccourci', () => {
  const ids = new Set(ACTIONS.map((a) => a.id)); assert.equal(ids.size, ACTIONS.length);
  for (const k of BUILDABLE) { assert.ok(ids.has('c.' + k)); for (const t of [...(DEF[k].train || []), ...(DEF[k].up || [])]) assert.ok(ids.has('b.' + t)); }
});
test('réaffecter libère l’action en conflit, y compris une touche globale', () => {
  applyPreset('azerty');
  assert.deepEqual(bind('u.move', 'X').map((x) => x.id), ['u.stop']);
  assert.deepEqual(bind('cam.eye', 'E').map((x) => x.id).sort(), ['b.catapult', 'b.militia', 'b.monk', 'b.soldier', 'b.upAtk', 'b.upHp', 'b.upPick', 'b.worker', 'c.hall']);
});
test('tous les raccourcis se changent : groupes, validation, annulation, modificateurs', () => {
  applyPreset('azerty');
  bind('grp.1', 'Numpad1'); assert.equal(globalAction('Numpad1'), 'grp.1');
  bind('sys.cancel', 'Backspace'); assert.equal(globalAction('Backspace'), 'sys.cancel');
  bind('mod.queue', 'Alt'); assert.ok(held({ altKey: true }, 'mod.queue')); assert.ok(!held({ shiftKey: true }, 'mod.queue'));
  assert.equal(normKey({ key: 'e', code: 'KeyE', altKey: true }), 'E');
});
test('chiffres lus par position physique', () => { applyPreset('azerty'); assert.equal(globalAction(normKey({ key: '&', code: 'Digit1' })), 'grp.1'); assert.ok(RESERVED.test('F5') && !RESERVED.test('F4')); });
