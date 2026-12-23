import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step } from '../src/sim/world.js';
import { G, terrain, wood, bmap, tIdx } from '../src/sim/state.js';
import * as core from '../src/sim/core.js';
import { findPath, resetPathBudget, passable, goalRect } from '../src/sim/path.js';
import { MW, MH, NT, TREE, GRASS, TS, DEF } from '../src/config.js';
import { smart, queueAt, cancelBuilding } from '../src/sim/commands.js';

const run = (s) => { for (let i = 0; i < s * 30 && G.state === 'play'; i++) step(); };
const mine0 = () => core.findMineNear(14 * TS, 54 * TS, 400);
const own = (k) => G.ents.filter((e) => e.team === 0 && e.kind === k && !e.dead);

test('la carte est symétrique et les deux camps se rejoignent', () => {
  for (const seed of [1, 42, 999, 123456]) {
    createGame('normal', seed);
    for (let i = 0; i < NT; i++) assert.equal(terrain[i], terrain[NT - 1 - i]);
    const u = own('worker')[0], e = G.ents.find((x) => x.team === 1 && x.kind === 'worker');
    resetPathBudget(5);
    const seen = new Uint8Array(NT), q = [tIdx((u.x / TS) | 0, (u.y / TS) | 0)], goal = tIdx((e.x / TS) | 0, (e.y / TS) | 0);
    while (q.length) { const c = q.pop(); if (seen[c]) continue; seen[c] = 1; const x = c % MW, y = (c / MW) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (passable(x + a, y + b)) q.push(tIdx(x + a, y + b)); }
    assert.ok(seen[goal], `graine ${seed}`);
  }
});
test('la récolte d’or et de bois alimente les réserves', () => {
  createGame('facile', 42);
  const w = own('worker'), m = mine0();
  smart([w[0], w[1]], m.x, m.y, false, m);
  const t = core.findTree(6, 52, 14);
  smart([w[2]], ((t % MW) + 0.5) * TS, (((t / MW) | 0) + 0.5) * TS, false, null);
  const [g, b] = G.res[0];
  run(40);
  assert.ok(G.res[0][0] > g, 'or'); assert.ok(G.res[0][1] > b, 'bois');
});
test('un arbre presque vide ne crée pas de bois', () => {
  createGame('facile', 42);
  const u = own('worker')[0], t = core.findTree(6, 52, 14);
  wood[t] = 3;
  core.setOrder(u, { t: 'gather', tree: t, ph: 'go' });
  for (let i = 0; i < 1200 && !u.carry; i++) step();
  assert.equal(u.carry.n, 3); assert.equal(terrain[t], GRASS);
});
test('un mineur surpris par l’épuisement passe à la mine suivante', () => {
  createGame('facile', 42);
  const [a, b] = own('worker'), m = mine0();
  const m2 = core.mkBuilding('mine', 2, m.tx, m.ty + 6, true); m2.gold = 500;
  m.gold = 10;
  smart([a, b], m.x, m.y, false, m);
  run(25);
  assert.ok(m.dead);
  for (const u of [a, b]) { assert.equal(u.order.t, 'gather'); assert.equal(u.order.mine, m2); }
});
test('un bâtisseur tué rembourse le chantier non commencé, dans les deux camps', () => {
  createGame('normal', 42);
  for (const team of [0, 1]) {
    const u = G.ents.find((e) => e.team === team && e.kind === 'worker' && e.order.t === 'idle'), r = [...G.res[team]];
    core.pay(team, DEF.farm.cost);
    core.setOrder(u, { t: 'build', kind: 'farm', tx: 2, ty: 2, paid: true });
    core.kill(u);
    assert.deepEqual(G.res[team], r);
  }
});
test('annuler un chantier rend 75 % et libère le terrain', () => {
  createGame('normal', 42);
  const b = core.mkBuilding('farm', 0, 20, 52, false), g = G.res[0][0];
  cancelBuilding(b);
  assert.equal(G.res[0][0], g + Math.round(70 * 0.75)); assert.equal(bmap[tIdx(20, 52)], 0);
});
test('la formation respecte coût et ravitaillement', () => {
  createGame('normal', 42);
  const h = own('hall');
  assert.deepEqual(core.supply(0), { cap: 10, used: 4 }); assert.deepEqual(core.supply(1), { cap: 10, used: 4 });
  for (let i = 0; i < 5; i++) queueAt(h, 'worker');
  assert.equal(h[0].queue.length, 5); assert.equal(G.res[0][0], 250);
  while (h[0].queue.length === 5) step();
  queueAt(h, 'worker'); assert.equal(h[0].queue.length, 5);
  while (h[0].queue.length === 5) step();
  queueAt(h, 'worker'); // 10 sur 10 : refusé
  assert.equal(h[0].queue.length, 4); assert.equal(G.res[0][0], 200);
  run(70);
  assert.equal(own('worker').length, 10);
});
test('les paysans de départ sont alignés devant l’hôtel de ville, des deux côtés', () => {
  for (let seed = 1; seed <= 200; seed++) {
    createGame('normal', seed);
    for (const team of [0, 1]) {
      const s = team ? -1 : 1, h = G.ents.find((e) => e.team === team && e.kind === 'hall'), w = G.ents.filter((e) => e.team === team && e.kind === 'worker');
      assert.deepEqual(w.map((u) => [(s * (u.x - h.x)) / TS, Math.round((s * (u.y - h.y) * 10) / TS) / 10]), [[-1.5, 3.1], [-0.5, 3.1], [0.5, 3.1], [1.5, 3.1]]);
    }
  }
});
test('la grille spatiale trouve le même ennemi qu’un balayage complet', () => {
  createGame('normal', 7);
  for (let i = 0; i < 160; i++) { const p = [200 + ((i * 97) % 1600), 200 + ((i * 61) % 1600)]; core.mkUnit(i % 2 ? 'soldier' : 'archer', i % 3 ? 1 : 0, ...p); }
  core.rebuildGrid(); G.reveal = true; core.updVis();
  for (const u of core.units.slice(0, 80)) {
    let best = null, bs = 1e9;
    for (const e of G.ents) { if (e.dead || e.team === u.team || e.team === 2) continue; const d = core.edgeDist(u, e); if (d > 224) continue; const s = d + (e.isB ? (DEF[e.kind].atk ? 2 : 5) * TS : 0) + (e.kind === 'worker' ? TS : 0); if (s < bs) { bs = s; best = e; } }
    const f = core.findEnemy(u, 224);
    assert.equal(f && f.id, best && best.id);
  }
});
test('partie longue : aucune position invalide, l’IA se développe puis l’emporte sur un joueur passif', () => {
  createGame('difficile', 42);
  for (let s = 0; s < 900 && G.state === 'play'; s++) {
    run(1);
    for (const e of G.ents) assert.ok(Number.isFinite(e.x + e.y + e.hp) && e.x >= 0 && e.y >= 0 && e.x <= MW * TS && e.y <= MH * TS);
  }
  assert.equal(G.state, 'end'); assert.equal(G.winner, 1);
});
