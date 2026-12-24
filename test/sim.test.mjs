import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step } from '../src/sim/world.js';
import { G, bus, terrain, wood, bmap, deck, tIdx } from '../src/sim/state.js';
import * as core from '../src/sim/core.js';
import { findPath, resetPathBudget, passable, goalRect } from '../src/sim/path.js';
import { byType, sample, newHist, packStats } from '../src/sim/stats.js';
import { MW, MH, NT, TREE, GRASS, WATER, TS, DEF, UPG } from '../src/config.js';
import { smart, exec, placeOk, queueAt, cancelBuilding } from '../src/sim/commands.js';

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
test('un plan reste en place sans son bâtisseur, invisible et sans collision, puis prend forme au premier coup', () => {
  createGame('normal', 42);
  const [a, b] = own('worker'), g = G.res[0][0], tx = 12, ty = 55;
  assert.ok(exec(0, { k: 'build', u: [a.id], kind: 'farm', tx, ty }));
  const p = G.plans[0];
  assert.equal(G.res[0][0], g - 70); assert.equal(bmap[tIdx(tx, ty)], 0); assert.ok(!G.ents.includes(p)); assert.ok(passable(tx, ty));
  assert.equal(exec(0, { k: 'build', u: [b.id], kind: 'farm', tx: tx + 1, ty }), false, 'deux plans ne se chevauchent pas');
  core.kill(a); assert.equal(G.plans.length, 1); assert.equal(G.res[0][0], g - 70);
  assert.ok(exec(0, { k: 'smart', u: [b.id], x: p.x, y: p.y, e: p.id })); assert.equal(b.order.b, p);
  let n = 0; while (p.plan && n++ < 600) step();
  assert.ok(G.ents.includes(p)); assert.equal(bmap[tIdx(tx, ty)], p.id); assert.ok(p.prog < 0.05); assert.equal(G.plans.length, 0);
  run(25); assert.ok(p.done);
});
test('retirer un plan rembourse tout et libère les bâtisseurs', () => {
  createGame('normal', 42);
  const a = own('worker')[0], r = [...G.res[0]];
  exec(0, { k: 'build', u: [a.id], kind: 'farm', tx: 12, ty: 55 });
  assert.ok(exec(0, { k: 'cancel', b: [G.plans[0].id] })); assert.deepEqual(G.res[0], r); assert.equal(G.plans.length, 0); assert.equal(a.order.t, 'idle');
});
test('Maj + clic répartit les bâtiments entre les paysans choisis', () => {
  createGame('normal', 42); G.res[0] = [5000, 5000];
  const w = own('worker').slice(0, 3), u = w.map((x) => x.id);
  smart([w[0]], mine0().x, mine0().y, false, mine0());
  const put = () => { for (let ty = 49; ty < 60; ty++) for (let tx = 10; tx < 20; tx++) if (placeOk('farm', tx, ty)) return [tx, ty]; };
  for (let i = 0; i < 3; i++) { const [tx, ty] = put(); assert.ok(exec(0, { k: 'build', u, kind: 'farm', tx, ty, q: true })); }
  assert.equal(new Set(w.map((x) => x.order.b)).size, 3); for (const x of w) assert.equal(x.order.t, 'build');
  const [tx, ty] = put(); assert.ok(exec(0, { k: 'build', u, kind: 'farm', tx, ty, q: true })); assert.equal(w.reduce((n, x) => n + x.oq.length, 0), 1);
  run(60); assert.equal(own('farm').filter((f) => f.done).length, 4);
});
test('deux unités ou deux troupes qui se croisent ne tournent pas l’une autour de l’autre', () => {
  for (const foes of [0, 1]) for (const n of [1, 9]) {
    createGame('normal', 42); terrain.fill(GRASS); core.rebuildGrid();
    const A = [], B = [];
    for (let i = 0; i < n; i++) { A.push(core.mkUnit('worker', 0, 800 + (i % 3) * 20, 1000 + ((i / 3) | 0) * 20)); B.push(core.mkUnit('worker', foes, 1200 + (i % 3) * 20, 1000 + ((i / 3) | 0) * 20)); }
    for (const u of A) core.setOrder(u, { t: 'move', x: u.x + 400, y: u.y }); for (const u of B) core.setOrder(u, { t: 'move', x: u.x - 400, y: u.y });
    const all = [...A, ...B], back = new Map(), t = new Map(); let k = 0;
    while (all.some((u) => u.order.t !== 'idle') && k++ < 900) {
      step();
      for (const u of all) { const s = A.includes(u) ? 1 : -1, d = (u.x - u.px) * s; if (u.order.t === 'move' && d < -0.05) back.set(u, (back.get(u) || 0) - d); if (u.order.t === 'idle' && !t.has(u)) t.set(u, k / 30); }
    }
    const worst = Math.max(...t.values()), ideal = 400 / DEF.worker.spd;
    assert.equal(t.size, all.length); assert.ok(worst < ideal * 1.2, `${n} contre ${n} : ${worst.toFixed(1)} s au lieu de ${ideal.toFixed(1)}`);
    for (const v of back.values()) assert.ok(v < 12, `recul de ${v.toFixed(1)} px`);
  }
});
test('le moine soigne, et sa conversion suit les distances de 6 et 12 mètres', () => {
  createGame('normal', 42); G.ai = null; G.reveal = true; terrain.fill(GRASS);
  const m = core.mkUnit('monk', 0, 1000, 1000), a = core.mkUnit('soldier', 0, 1040, 1000); a.hp = 20; core.updVis();
  run(6); assert.ok(a.hp > 35, 'soin automatique'); a.x = 300; a.y = 300; a.hp = a.maxhp;
  const e = core.mkUnit('knight', 1, 1080, 1000); e.team = 1; core.setOrder(e, { t: 'hold' }); m.x = 1000; m.y = 1000; core.setOrder(m, { t: 'idle' }); m.hp = m.maxhp = 1e5; core.updVis(); step();
  assert.equal(exec(0, { k: 'smart', u: [m.id], x: e.x, y: e.y, e: e.id }), false, 'recherche absente');
  G.upg[0].upConv = 1; assert.ok(exec(0, { k: 'smart', u: [m.id], x: e.x, y: e.y, e: e.id }));
  const hold = (d, s) => { for (let i = 0; i < s * 30; i++) { e.x = m.x + d; e.y = m.y; core.updVis(); step(); } };
  hold(90, 2); const p = m.order.p; assert.ok(p > 1.9 && p < 2.1, `jauge ${p}`);
  hold(150, 1); assert.ok(Math.abs(m.order.p - p) < 0.05, 'la jauge attend entre 6 et 12 m');
  hold(210, 0.2); assert.equal(m.order.p, 0, 'perdue au-delà de 12 m');
  hold(90, 4.2); assert.equal(e.team, 0); assert.ok(m.rest > G.time + 118);
  const f = core.mkUnit('soldier', 1, m.x + 40, m.y); core.updVis(); assert.equal(exec(0, { k: 'convert', u: [m.id], x: f.x, y: f.y, e: f.id }), false, 'repos de deux minutes');
});
test('Forge en 5 niveaux, Académie à recherches uniques', () => {
  createGame('normal', 42); G.res[0] = [1e5, 1e5];
  const f = core.mkBuilding('forge', 0, 20, 52, true), ac = core.mkBuilding('academy', 0, 24, 52, true), s = core.mkUnit('archer', 0, 800, 1700), w = own('worker')[0], h = own('hall')[0];
  assert.equal(UPG.upAtk.max, 5); assert.equal(UPG.upArm.max, 5);
  for (let i = 0; i < 5; i++) { assert.ok(exec(0, { k: 'train', b: [f.id], what: 'upAtk' })); while (f.queue.length) core.updBuilding(f, 1); }
  assert.equal(exec(0, { k: 'train', b: [f.id], what: 'upAtk' }), false); assert.equal(core.atkOf(s), 12);
  w.hp = 20; h.hp = 750;
  for (const k of ['upHp', 'upFire', 'upArch']) { assert.ok(exec(0, { k: 'train', b: [ac.id], what: k })); while (ac.queue.length) core.updBuilding(ac, 1); assert.equal(exec(0, { k: 'train', b: [ac.id], what: k }), false); }
  assert.equal(w.maxhp, 48); assert.equal(w.hp, 24); assert.equal(h.maxhp, 1800); assert.equal(h.hp, 900); assert.equal(core.atkOf(s), 14.4); assert.equal(core.mkUnit('soldier', 0, 900, 900).maxhp, 96); assert.equal(core.mkUnit('soldier', 1, 900, 900).maxhp, 80);
});
test('l’alerte d’attaque ne sonne qu’après 10 secondes sans dégâts', () => {
  createGame('normal', 42); const keep = bus.alert; let n = 0; bus.alert = (t, x, y, big) => { if (t === 0 && big) n++; };
  const h = own('hall')[0], hit = () => core.hurt(h, 1, null);
  hit(); assert.equal(n, 1); for (let i = 0; i < 30; i++) { G.time += 5; hit(); } assert.equal(n, 1); G.time += 9.9; hit(); assert.equal(n, 1); G.time += 10; hit(); assert.equal(n, 2);
  bus.alert = keep;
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

const field = () => { createGame('normal', 42); G.ai = null; G.reveal = true; terrain.fill(GRASS); core.rebuildGrid(); core.updVis(); };
test('un paysan répare un bâtiment abîmé pour la moitié du prix au prorata, et s’arrête sans ressources', () => {
  createGame('normal', 42); const f = core.mkBuilding('farm', 0, 12, 56, true), w = own('worker')[0]; f.hp = f.maxhp / 2; G.res[0] = [500, 300];
  assert.ok(exec(0, { k: 'smart', u: [w.id], x: f.x, y: f.y, e: f.id })); run(25);
  assert.equal(f.hp, f.maxhp); assert.equal(w.order.t, 'idle'); assert.ok(Math.abs(G.res[0][0] - (500 - 70 / 4)) < 0.2); assert.ok(Math.abs(G.res[0][1] - (300 - 40 / 4)) < 0.2);
  assert.equal(exec(0, { k: 'repair', u: [w.id], x: f.x, y: f.y, e: f.id }), false, 'déjà intact');
  f.hp = 100; G.res[0] = [0, 0]; exec(0, { k: 'repair', u: [w.id], x: f.x, y: f.y, e: f.id }); run(5); assert.equal(f.hp, 100); assert.equal(w.order.t, 'idle');
});
test('église et académie demandent un dépôt et une forge ; le pont un dépôt ; le dirigeable une académie', () => {
  createGame('normal', 42); G.res[0] = [9e3, 9e3];
  for (const k of ['church', 'academy']) assert.equal(core.missing(0, k), 'Dépôt, Forge');
  core.mkBuilding('depot', 0, 20, 52, true); assert.equal(core.missing(0, 'church'), 'Forge'); assert.ok(core.reqMet(0, 'bridge')); core.mkBuilding('forge', 0, 23, 52, true); assert.ok(core.reqMet(0, 'church') && core.reqMet(0, 'academy'));
  assert.equal(core.missing(0, 'airship'), 'Académie');
});
test('la conversion scande toutes les 0,5 s acquises, huit fois en tout', () => {
  field(); G.upg[0].upConv = 1; const m = core.mkUnit('monk', 0, 1000, 1000), e = core.mkUnit('worker', 1, 1060, 1000), keep = bus.cue, l = []; core.setOrder(e, { t: 'hold' }); bus.cue = (n, x, y, k) => l.push([k, +(m.order.p || 4).toFixed(2)]);
  exec(0, { k: 'convert', u: [m.id], x: e.x, y: e.y, e: e.id }); run(5); bus.cue = keep;
  assert.deepEqual(l.map((q) => q[0]), [1, 2, 3, 4, 5, 6, 7, 8]); l.forEach(([k, p]) => assert.ok(Math.abs(p - k * 0.5) < 0.05)); assert.equal(e.team, 0);
});
test('la catapulte tire sur un point du sol : dégâts dégressifs sur tous, nuls à une case', () => {
  field(); const c = core.mkUnit('catapult', 0, 800, 1000), at = [1000, 1000], u = [[0, 1], [16, 0], [-16, 1], [0, 0, 33]].map(([dx, team, dy = 0]) => { const e = core.mkUnit('knight', team, at[0] + dx, at[1] + dy); e.hp = e.maxhp = 1e4; return e; });
  const hurt = []; for (const e of u) e.order = { t: 'hold' }; G.stats[0].kills = 0;
  assert.ok(exec(0, { k: 'ground', u: [c.id], x: at[0], y: at[1] })); core.updUnit(c, 1 / 30); const p = G.proj[0]; assert.ok(p && !p.air); p.t = p.T; core.updProj(0);
  for (const e of u) hurt.push(1e4 - e.hp); const full = 42 * 100 / 145;
  assert.ok(hurt[0] > full * 0.84 && hurt[0] <= full); for (const i of [1, 2]) assert.ok(hurt[i] > full * 0.42 && hurt[i] <= full * 0.501); assert.equal(hurt[3], 0);
  assert.equal(c.order.t, 'ground');
});
test('le pont se bâtit sur l’eau seulement, travée après travée, ouvre le passage, et noie ceux qu’il porte en tombant', () => {
  field(); G.res[0] = [0, 200]; core.mkBuilding('depot', 0, 20, 30, true); for (let y = 0; y < 64; y++) for (const x of [30, 31, 32]) terrain[tIdx(x, y)] = WATER;
  const w = [core.mkUnit('worker', 0, 900, 976), core.mkUnit('worker', 0, 900, 1010)], u = w.map((x) => x.id), put = (tx) => exec(0, { k: 'build', u, kind: 'bridge', tx, ty: 30, q: true });
  assert.equal(put(29), false, 'pas sur la terre'); assert.equal(put(31), false, 'pas au milieu de l’eau'); assert.ok(put(30) && put(31) && put(32)); assert.deepEqual(G.res[0], [0, 140]);
  assert.ok(!passable(30, 30)); run(40); for (const x of [30, 31, 32]) { assert.ok(passable(x, 30), `travée ${x}`); assert.equal(deck[tIdx(x, 30)], 1); }
  const s = core.mkUnit('soldier', 1, 900, 976); core.setOrder(s, { t: 'move', x: 1100, y: 976 }); let far = 0; for (let i = 0; i < 180; i++) { step(); far = Math.max(far, s.x); } assert.ok(far > 1090, 'l’ennemi traverse aussi');
  s.x = 31.5 * 32; s.y = 30.5 * 32; const b = G.ents.find((e) => e.kind === 'bridge' && e.tx === 31);
  core.kill(b); assert.ok(s.dead); assert.ok(!passable(31, 30)); assert.equal(deck[tIdx(31, 30)], 0);
});
test('le dirigeable survole tout, seuls les tireurs l’atteignent, et il ne maintient pas un camp en vie', () => {
  field(); for (let y = 0; y < 64; y++) { terrain[tIdx(30, y)] = TREE; terrain[tIdx(31, y)] = WATER; }
  const a = core.mkUnit('airship', 0, 900, 1000); exec(0, { k: 'move', u: [a.id], x: 1100, y: 1000 }); run(4); assert.ok(Math.abs(a.x - 1100) < 1, 'traverse arbres et eau');
  const l = core.mkUnit('soldier', 1, 1130, 1000), r = core.mkUnit('archer', 1, 1180, 1000); core.updVis(); core.rebuildGrid();
  assert.equal(core.findEnemy(l, 300), null); assert.equal(core.findEnemy(r, 300), a); assert.equal(exec(1, { k: 'smart', u: [l.id], x: a.x, y: a.y, e: a.id }), false);
  run(5); assert.ok(a.hp < a.maxhp); assert.equal(l.order.t, 'idle'); const h = a.hp; a.x = 300; a.y = 300; r.x = 1800; r.y = 200; core.setOrder(r, { t: 'hold' }); run(1);
  const c = core.mkUnit('catapult', 1, 420, 300); exec(1, { k: 'ground', u: [c.id], x: 300, y: 300 }); run(3); assert.equal(a.hp, h, 'un tir au sol passe dessous'); core.kill(c);
  let win = null; const keep = bus.end; bus.end = (x) => { win = x; }; core.mkBuilding('bridge', 0, 31, 5, true); core.kill(own('hall')[0]); run(2); assert.equal(win, 1); bus.end = keep;
});
test('une tour lève 5 miliciens au plus, qui s’en vont après 30 secondes', () => {
  createGame('normal', 42); G.ai = null; G.res[0] = [1000, 0]; const t = core.mkBuilding('tower', 0, 12, 56, true), lost = G.stats[0].lost;
  for (let i = 0; i < 5; i++) assert.ok(exec(0, { k: 'train', b: [t.id], what: 'militia' })); assert.equal(exec(0, { k: 'train', b: [t.id], what: 'militia' }), false); assert.equal(G.res[0][0], 925);
  run(16); assert.equal(own('militia').length, 5); assert.equal(core.supply(0).used, 4); assert.equal(exec(0, { k: 'train', b: [t.id], what: 'militia' }), false);
  const first = own('militia')[0]; run(18); assert.ok(first.dead); assert.ok(exec(0, { k: 'train', b: [t.id], what: 'militia' })); run(14); assert.equal(own('militia').length, 1); assert.equal(G.stats[0].lost, lost);
});

test('les statistiques suivent récoltes, pertes civiles et militaires, constructions, conversions et dépenses', () => {
  field(); G.res[0] = [1000, 1000]; const [S, F] = G.stats, w = own('worker')[0];
  exec(0, { k: 'build', u: [w.id], kind: 'farm', tx: 12, ty: 56 }); assert.deepEqual(S.sp.b, [70, 40]); run(30); assert.equal(S.built, 1); assert.equal(S.bt.farm, 1);
  const h = own('hall')[0]; exec(0, { k: 'train', b: [h.id], what: 'worker' }); exec(0, { k: 'train', b: [h.id], what: 'worker' }); exec(0, { k: 'unq', b: [h.id] }); assert.deepEqual(S.sp.u, [50, 0]); run(10); assert.equal(S.made, 1); assert.equal(S.mk.worker, 1);
  const a = core.mkUnit('knight', 0, 900, 900), v = core.mkUnit('worker', 1, 900, 900), z = core.mkUnit('soldier', 1, 900, 900), al = core.mkUnit('soldier', 0, 900, 900);
  core.hurt(v, 1e4, a); core.hurt(z, 10, a); core.hurt(z, 1e4, a); core.hurt(al, 1e4, a);
  assert.equal(S.kills, 2); assert.equal(byType(S.kl, true), 1); assert.equal(byType(S.kl, false), 1); assert.equal(byType(F.ls, true), 1); assert.equal(S.own, 1); assert.equal(S.lost, 1); assert.ok(Math.abs(S.dmg - 120) < 1e-6, `dégâts réels ${S.dmg}`); assert.equal(F.hit, S.dmg);
  const e = core.mkUnit('archer', 1, 1050, 1000), m = core.mkUnit('monk', 0, 1000, 1000); G.upg[0].upConv = 1; core.setOrder(e, { t: 'hold' }); exec(0, { k: 'convert', u: [m.id], x: 1, y: 1, e: e.id }); run(5); assert.equal(S.conv, 1); assert.equal(F.taken, 1); assert.equal(F.lost, 2, 'une conversion n’est pas un mort');
  const b = core.mkBuilding('farm', 1, 40, 30, true); core.kill(b); assert.equal(S.razed, 1); assert.equal(F.bl.farm, 1);
  assert.deepEqual([...new Set(G.hist.ev.map((q) => q[2]))].sort(), ['b', 'c', 'd', 'f']);
  G.hist = newHist(); for (let i = 0; i < 1500; i++) { G.time += 5; sample(); } assert.ok(G.hist.t.length <= 240 && G.hist.t.length > 80); assert.ok(G.hist.s[0].gold.length === G.hist.t.length); assert.ok(JSON.stringify(packStats()).length < 60000);
});
