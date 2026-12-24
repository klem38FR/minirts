// Hôte et invité partagent les modules d'état : on capture les messages, puis on les rejoue côté invité.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step } from '../src/sim/world.js';
import { G, setG, setMe, bus, terrain, VIS, bmap, deck } from '../src/sim/state.js';
import * as core from '../src/sim/core.js';
import { exec } from '../src/sim/commands.js';
import { HostSync, hostEvents, applyStart, applySnap, clientTick } from '../src/net/sync.js';
import { DEF, NT, TS } from '../src/config.js';

const wire = (o) => JSON.parse(JSON.stringify(o));
function hostGame(seconds, script) {
  setMe(0); createGame('normal', 42, 'play', true);
  const h = new HostSync(), ev = hostEvents(h), keep = { ...bus };
  Object.assign(bus, { msg: (t, c, team) => { if (team === 1) ev.msg(t, c); }, fx: ev.fx, tree: ev.tree, decal: ev.decal, alert: (t, x, y, b) => { if (t === 1) ev.alert(x, y, b); } });
  const log = [wire(h.start(42))];
  for (let i = 1; i <= seconds * 30; i++) { script && script(i); step(); if (i % 3 === 0) log.push(wire(h.snapshot())); }
  const truth = { ents: G.ents.filter((e) => e.team === 1).map((e) => ({ id: e.id, x: e.x, y: e.y, hp: e.hp, kind: e.kind })), res: [...G.res[1]], terrain: terrain.slice(), hidden: G.ents.filter((e) => e.team === 0 && !core.seeEnt(e, 1)).map((e) => e.id), G };
  Object.assign(bus, keep);
  return { log, truth, h };
}
const mine1 = () => core.findMineNear(56 * TS, 10 * TS, 500);

test('l’invité joue par commandes et retrouve l’état exact de son camp', () => {
  const { log, truth } = hostGame(45, (i) => {
    const w = G.ents.filter((e) => e.team === 1 && e.kind === 'worker').map((e) => e.id);
    if (i === 5) { const m = mine1(); assert.ok(exec(1, { k: 'smart', u: w.slice(0, 2), x: m.x, y: m.y, e: m.id })); }
    if (i === 6) { const t = core.findTree(56, 10, 16); assert.ok(exec(1, { k: 'smart', u: w.slice(2, 3), x: ((t % 64) + 0.5) * TS, y: (((t / 64) | 0) + 0.5) * TS })); }
    if (i === 7) assert.ok(exec(1, { k: 'train', b: [G.ents.find((e) => e.team === 1 && e.kind === 'hall').id], what: 'worker' }));
  });
  setMe(1);
  let now = 0; applyStart(log[0], now);
  for (const s of log.slice(1)) { for (let i = 0; i < 6; i++) clientTick(1 / 60); applySnap(s, (now += 100)); }
  assert.deepEqual(G.res[1], truth.res.map(Math.floor));
  for (const t of truth.ents) { const e = G.byId.get(t.id); assert.ok(e, t.kind); assert.ok(Math.abs(e.x - t.x) < 0.06 && Math.abs(e.y - t.y) < 0.06); }
  assert.equal(G.ents.filter((e) => e.team === 1).length, truth.ents.length);
  for (let i = 0; i < NT; i++) assert.equal(terrain[i], truth.terrain[i]);
  assert.ok(truth.ents.filter((e) => e.kind === 'worker').length === 5);
  setMe(0);
});
test('le brouillard est appliqué chez l’hôte : rien de caché n’est envoyé', () => {
  const { log, truth } = hostGame(5);
  const sent = new Set(log.flatMap((m) => (m.s || m).e || []).map((a) => a[0]));
  assert.ok(truth.hidden.length >= 5);
  for (const id of truth.hidden) assert.ok(!sent.has(id));
});
test('un instantané sans changement reste léger, une bataille aussi', () => {
  const { log } = hostGame(12, (i) => { if (i === 1) for (let k = 0; k < 80; k++) { const u = core.mkUnit(k % 3 ? 'soldier' : 'archer', k % 2, 900 + (k % 10) * 18 + (k % 2) * 160, 900 + ((k / 10) | 0) * 22); core.setOrder(u, { t: 'amove', x: 1024, y: 1000 }); } });
  const sz = log.slice(1).map((m) => JSON.stringify(m).length), avg = sz.reduce((a, b) => a + b) / sz.length;
  assert.ok(avg < 9000, `moyenne ${avg | 0} caractères`); assert.ok(Math.max(...sz) < 40000);
});
test('commandes malveillantes refusées', () => {
  setMe(0); createGame('normal', 42, 'play', true);
  const mineW = G.ents.find((e) => e.team === 1 && e.kind === 'worker'), his = G.ents.find((e) => e.team === 0 && e.kind === 'worker'), hall0 = G.ents.find((e) => e.team === 0 && e.kind === 'hall');
  assert.equal(exec(1, { k: 'move', u: [his.id], x: 500, y: 500 }), false); assert.equal(his.order.t, 'idle');
  assert.equal(exec(1, { k: 'move', u: [mineW.id], x: NaN, y: 1 }), false);
  assert.equal(exec(1, { k: 'train', b: [hall0.id], what: 'worker' }), false);
  assert.equal(exec(1, { k: 'train', b: [G.ents.find((e) => e.team === 1 && e.kind === 'hall').id], what: 'knight' }), false);
  assert.equal(exec(1, { k: 'build', u: [mineW.id], kind: 'mine', tx: 50, ty: 12 }), false);
  assert.equal(exec(1, { k: 'build', u: [mineW.id], kind: 'farm', tx: 10, ty: 50 }), false, 'terrain non exploré');
  exec(1, { k: 'smart', u: [mineW.id], x: 300, y: 1700, e: hall0.id }); assert.notEqual(mineW.order.t, 'attack', 'cible invisible');
  for (const c of [null, 5, {}, { k: 'zz' }, { k: 'rally', b: 'x', x: 1, y: 1 }, { k: 'stop', u: [{}] }]) exec(1, c);
  const r = [...G.res[1]]; for (let i = 0; i < 100; i++) exec(1, { k: 'move', u: [mineW.id], x: 900 + i, y: 200, q: true }); assert.ok(mineW.oq.length <= 40); assert.deepEqual(G.res[1], r);
  G.paused = true; assert.equal(exec(1, { k: 'stop', u: [mineW.id] }), false);
});
test('un bâtiment détruit hors de vue reste affiché jusqu’à revoir l’endroit', () => {
  setMe(0); createGame('normal', 42, 'play', true);
  const h = new HostSync(), f = core.mkBuilding('farm', 0, 30, 30, true); h.start(1);
  const s = core.mkUnit('soldier', 1, 33 * TS, 33 * TS); core.updVis(); assert.ok(h.snapshot().e.some((a) => a[0] === f.id));
  s.x = 40 * TS; s.y = 45 * TS; core.updVis(); core.kill(f); G.ents = G.ents.filter((e) => !e.dead); G.byId.delete(f.id);
  assert.ok(!(h.snapshot().x || []).some((a) => a[0] === f.id));
  s.x = s.y = 33 * TS; core.updVis(); assert.ok(h.snapshot().x.some((a) => a[0] === f.id && a[1] === 1));
});
test('fin de partie : le vainqueur est le camp qui a encore des bâtiments', () => {
  setMe(0); createGame('normal', 42, 'play', true); let w = null; bus.end = (x) => { w = x; };
  core.kill(G.ents.find((e) => e.team === 0 && e.kind === 'hall')); for (let i = 0; i < 200; i++) if (G.state === 'play') step();
  assert.equal(w, 1); bus.end = () => {};
});
test('un plan de l’hôte reste secret, celui de l’invité lui parvient puis prend forme ; une conversion change le camp chez lui', () => {
  let hidden, shown, w0;
  const { log, truth } = hostGame(30, (i) => {
    if (i === 3) {
      G.upg[1].upConv = 1; const w = G.ents.find((e) => e.team === 1 && e.kind === 'worker'); w0 = w.id;
      assert.ok(exec(1, { k: 'build', u: [w.id], kind: 'farm', tx: 50, ty: 12 })); shown = G.plans[0].id;
      const s = core.mkUnit('worker', 0, 53 * TS, 13 * TS); core.updVis(); hidden = core.mkPlan('farm', 0, 51, 16).id; core.setOrder(s, { t: 'hold' });
      const m = core.mkUnit('monk', 1, 54 * TS, 14 * TS); core.setOrder(m, { t: 'convert', tgt: s, p: 0 }); w0 = s.id;
    }
  });
  const all = log.flatMap((m) => (m.s || m).e || []);
  assert.ok(!all.some((a) => a[0] === hidden)); assert.ok(all.some((a) => a[0] === shown && a[6] === 2)); assert.ok(all.some((a) => a[0] === w0 && a[2] === 0) && all.some((a) => a[0] === w0 && a[2] === 1));
  setMe(1); let now = 0, saw = 0; applyStart(log[0], now);
  for (const s of log.slice(1)) { clientTick(0.1); applySnap(s, (now += 100)); if (G.plans.length) { saw++; assert.equal(bmap[12 * 64 + 50], 0); } }
  assert.ok(saw > 0); const f = G.byId.get(shown); assert.equal(f.plan, false); assert.ok(f.done); assert.equal(bmap[12 * 64 + 50], shown); assert.equal(G.byId.get(w0).team, 1);
  assert.equal(G.ents.filter((e) => e.team === 1).length, truth.ents.length); setMe(0);
});
test('pont, milicien et dirigeable parviennent à l’invité', () => {
  let ids; const { log } = hostGame(12, (i) => { if (i !== 3) return;
    for (const [x, y] of [[50, 14], [50, 15]]) terrain[y * 64 + x] = 1; core.mkBuilding('depot', 1, 47, 8, true); const t = core.mkBuilding('tower', 1, 50, 9, true), b = core.mkBuilding('bridge', 1, 50, 14, true), a = core.mkUnit('airship', 1, 52 * TS, 12 * TS);
    assert.ok(exec(1, { k: 'train', b: [t.id], what: 'militia' })); core.setOrder(a, { t: 'move', x: 1000, y: 300 }); ids = [t.id, b.id, a.id]; });
  setMe(1); let now = 0; applyStart(log[0], now); for (const s of log.slice(1)) { clientTick(0.1); applySnap(s, (now += 100)); }
  assert.equal(deck[14 * 64 + 50], 1); assert.equal(bmap[14 * 64 + 50], 0); const m = G.ents.find((e) => e.kind === 'militia'); assert.equal(m.src, ids[0]); assert.ok(m.until > G.time + 15); assert.equal(core.militiaOf(G.byId.get(ids[0])), 1); assert.ok(Math.abs(G.byId.get(ids[2]).x - 1000) < 2); setMe(0);
});
