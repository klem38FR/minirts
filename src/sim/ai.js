// Adversaire : économie, constructions, recherches, défense et vagues d'assaut.
import { TS, MW, MH, DEF, UPG, CONV, MILITIA_MAX } from '../config.js';
import { G, bmap, tIdx, tileOf } from './state.js';
import { lvl, costOf, supply, hasBuilt, reqMet, afford, pay, findTree, findMineNear, setOrder, canPlace, mkPlan, convRefusal, isAir, militiaOf } from './core.js';
export function aiTick() {
  const A = G.ai,
    C = G.cfg,
    t = G.time;
  const mine = G.ents.filter((e) => !e.dead && e.team === 1);
  const B = (k) => mine.filter((e) => e.kind === k);
  const hall = B('hall')[0];
  if (hall) A.home = [hall.tx + 2, hall.ty + 2];
  const workers = B('worker'),
    army = mine.filter((e) => !e.isB && e.kind !== 'worker');
  const plans = G.plans.filter((p) => p.team === 1);
  const pending = (k) => B(k).some((b) => !b.done) || plans.some((p) => p.kind === k);
  // Plan ou chantier sans bâtisseur : on y renvoie le paysan disponible le plus proche.
  for (const b of [...plans, ...mine.filter((e) => e.isB && !e.done)]) {
    if (workers.some((w) => w.order.t === 'build' && w.order.b === b)) continue;
    const w = workers.filter((w) => w.order.t !== 'build' && !w.inside).sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0];
    if (w) setOrder(w, { t: 'build', b });
  }
  // Réparations : un paysan par bâtiment entamé, deux chantiers au plus
  if (G.res[1][0] > 150 && G.res[1][1] > 80) {
    let n = workers.filter((w) => w.order.rep).length;
    for (const b of mine) {
      if (n >= 2) break;
      if (!b.isB || !b.done || b.hp > b.maxhp * 0.75 || workers.some((w) => w.order.b === b)) continue;
      const w = workers.filter((w) => w.order.t !== 'build' && !w.inside).sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0];
      if (w) setOrder(w, { t: 'build', b, rep: true }), n++;
    }
  }
  const sp = supply(1);
  let saving = false;
  const want = (k, cond) => {
    if (!cond || pending(k)) return;
    if (!reqMet(1, k)) return;
    if (!aiBuild(k)) saving = true;
  };
  want('farm', sp.cap < 100 && sp.cap - sp.used <= 4);
  want('barracks', workers.length >= 5 && B('barracks').length === 0);
  want('depot', t > 110 && B('depot').length === 0 && B('barracks').length > 0);
  want('tower', t > C.tTower && B('tower').length < C.towers && B('barracks').length > 0);
  want('forge', t > C.tForge && B('forge').length === 0);
  want('barracks', t > C.t2 && B('barracks').length < 2);
  want('workshop', t > C.tShop && B('workshop').length === 0);
  want('church', t > C.tShop + 40 && B('church').length === 0 && B('barracks').length > 0);
  want('academy', t > C.tShop + 150 && B('academy').length === 0 && B('forge').length > 0);
  if (G.res[1][0] > 700 && t > C.t2) want('barracks', B('barracks').length < 3);
  if (!hall && workers.length && !pending('hall')) want('hall', true);
  if (hall && hall.done && !hall.queue.length && workers.length < C.maxW) aiTrain(hall, 'worker');
  const forge = B('forge').find((f) => f.done);
  if (forge && !forge.queue.length && t > C.tForge + 60) {
    for (const k of ['upAtk', 'upArm'])
      if (lvl(1, k) < Math.min(UPG[k].max, 1 + Math.floor((t - C.tForge) / 170)) && !saving) {
        if (aiTrain(forge, k)) break;
      }
  }
  const dep = B('depot').find((f) => f.done);
  if (dep && !dep.queue.length && !saving && G.res[1][0] > 350) {
    for (const k of ['upPick', 'upAxe'])
      if (lvl(1, k) < Math.min(6, 1 + Math.floor(t / 150))) {
        if (aiTrain(dep, k)) break;
      }
  }
  if (!saving && army.length < C.maxArmy + Math.floor(t / 120) * 2) {
    for (const b of B('barracks'))
      if (b.done && b.queue.length < 2) {
        const r = Math.random();
        const k = hasBuilt(1, 'forge') && r < 0.25 ? 'knight' : r < 0.6 ? 'soldier' : 'archer';
        aiTrain(b, k);
      }
    for (const b of B('workshop')) if (b.done && !b.queue.length && B('catapult').length < 2) aiTrain(b, 'catapult');
  }
  // savoir et foi : une recherche à la fois, sans affamer l'armée
  const rich = G.res[1][0] > 650 && !saving;
  for (const b of [...B('academy'), ...B('church')])
    if (b.done && !b.queue.length && rich)
      for (const k of DEF[b.kind].up)
        if (!lvl(1, k) && (k !== 'upConv' || (G.diff === 'difficile' && G.res[1][0] > 1500)) && aiTrain(b, k)) break;
  const monks = B('monk'),
    ch = B('church').find((b) => b.done && !b.queue.length);
  if (ch && !saving && army.length >= 8 && monks.length < (G.diff === 'facile' ? 1 : 3)) aiTrain(ch, 'monk');
  for (const u of monks) {
    if (u.order.t === 'convert' || convRefusal(u)) continue;
    const foe = G.ents.find((e) => !e.dead && !e.isB && e.team === 0 && !e.inside && !isAir(e) && e.kind !== 'worker' && Math.hypot(e.x - u.x, e.y - u.y) < CONV.near * 1.3);
    if (foe) setOrder(u, { t: 'convert', tgt: foe, p: 0 });
  }
  // affectation des paysans
  const drop = hall || B('depot')[0];
  if (drop) {
    let gold = workers.filter((w) => w.order.t === 'gather' && w.order.mine).length;
    for (const w of workers) {
      if (w.order.t !== 'idle') continue;
      const m = findMineNear(drop.x, drop.y, 16 * TS);
      if (m && gold < Math.ceil(workers.length * 0.6)) {
        setOrder(w, { t: 'gather', mine: m, ph: 'go' });
        gold++;
      } else {
        const tr = findTree(tileOf(w.x), tileOf(w.y), 18);
        if (tr != null) setOrder(w, { t: 'gather', tree: tr, ph: 'go' });
        else if (m) setOrder(w, { t: 'gather', mine: m, ph: 'go' });
      }
    }
  }
  // défense
  let threat = null;
  for (const e of G.ents) {
    if (e.dead || e.team !== 0 || e.isB || e.inside || isAir(e)) continue;
    for (const b of mine) {
      if (!b.isB) continue;
      if (Math.hypot(e.x - b.x, e.y - b.y) < 11 * TS) {
        threat = e;
        break;
      }
    }
    if (threat) break;
  }
  if (threat)
    for (const u of army) {
      if (A.att.has(u.id) && Math.hypot(u.x - threat.x, u.y - threat.y) > 16 * TS) continue;
      if (u.order.t === 'idle' || (u.order.t === 'amove' && !u.order.tgt && !A.att.has(u.id)) || u.order.guard)
        setOrder(u, { t: 'amove', x: threat.x, y: threat.y });
    }
  if (threat)
    for (const b of B('tower')) if (b.done && b.queue.length < 2 && militiaOf(b) < MILITIA_MAX && Math.hypot(b.x - threat.x, b.y - threat.y) < 10 * TS) aiTrain(b, 'militia');
  // vagues
  for (const id of [...A.att]) {
    const u = G.byId.get(id);
    if (!u || u.dead || u.team !== 1) A.att.delete(id);
  }
  if (t >= A.next) {
    const ready = army.filter((u) => !A.att.has(u.id) && !u.until);
    if (ready.length >= A.wave) {
      const tg = playerTarget(ready[0]);
      if (tg) {
        for (const u of ready) {
          A.att.add(u.id);
          setOrder(u, { t: 'amove', x: tg.x, y: tg.y });
        }
        A.next = t + C.interval;
        A.wave += C.grow;
      }
    }
  }
  for (const id of A.att) {
    const u = G.byId.get(id);
    if (u && u.order.t === 'idle') {
      const tg = playerTarget(u);
      if (tg) setOrder(u, { t: 'amove', x: tg.x, y: tg.y });
    }
  }
}
export function playerTarget(u) {
  let best = null,
    bd = 1e9;
  for (const e of G.ents) {
    if (e.dead || e.team !== 0 || e.inside || isAir(e) || e.kind === 'bridge') continue;
    const d = Math.hypot(e.x - u.x, e.y - u.y) + (e.isB ? 0 : 6 * TS);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  return best;
}
export function aiTrain(b, k) {
  const c = costOf(1, k);
  if (!afford(1, c)) return false;
  if (DEF[k]) {
    const s = supply(1);
    if (s.used + DEF[k].sup > s.cap) return false;
  }
  pay(1, c, DEF[k] ? 'u' : 'r');
  b.queue.push(k);
  return true;
}
export function aiBuild(kind) {
  const d = DEF[kind];
  if (!afford(1, d.cost)) return false;
  const spot = aiSpot(kind);
  if (!spot) return true;
  const ws = G.ents.filter((e) => !e.dead && e.team === 1 && e.kind === 'worker' && e.order.t !== 'build' && !e.inside);
  if (!ws.length) return true;
  ws.sort(
    (a, b) =>
      (a.carry ? 1 : 0) -
      (b.carry ? 1 : 0) +
      (Math.hypot(a.x - spot[0] * TS, a.y - spot[1] * TS) - Math.hypot(b.x - spot[0] * TS, b.y - spot[1] * TS)) / 400,
  );
  pay(1, d.cost, 'b');
  setOrder(ws[0], { t: 'build', b: mkPlan(kind, 1, spot[0], spot[1]) });
  return true;
}
export function aiSpot(kind) {
  const d = DEF[kind],
    h = G.ai.home;
  let c = h;
  if (kind === 'depot') {
    const t = findTree(h[0], h[1], 18);
    if (t != null) c = [t % MW, (t / MW) | 0];
  }
  if (kind === 'tower') c = [h[0] - 5, h[1] + 6];
  const hall = G.ents.find((e) => !e.dead && e.team === 1 && e.kind === 'hall');
  const m = hall && findMineNear(hall.x, hall.y, 14 * TS);
  let lane = null;
  if (hall && m) {
    lane = [
      Math.min(hall.tx, m.tx) - 1,
      Math.min(hall.ty, m.ty) - 1,
      Math.max(hall.tx + hall.w, m.tx + m.w),
      Math.max(hall.ty + hall.h, m.ty + m.h),
    ];
  }
  for (let r = kind === 'depot' ? 2 : 3; r <= 15; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const tx = c[0] + dx - (d.w >> 1),
          ty = c[1] + dy - (d.h >> 1);
        if (!canPlace(kind, tx, ty, 1, false)) continue;
        if (lane && tx < lane[2] && tx + d.w > lane[0] && ty < lane[3] && ty + d.h > lane[1]) continue;
        let ok = true;
        for (let y = ty - 1; y <= ty + d.h && ok; y++)
          for (let x = tx - 1; x <= tx + d.w; x++) {
            if (x < 0 || y < 0 || x >= MW || y >= MH) {
              ok = false;
              break;
            }
            if (bmap[tIdx(x, y)] || G.plans.some((p) => p.team === 1 && x >= p.tx && x < p.tx + p.w && y >= p.ty && y < p.ty + p.h)) {
              ok = false;
              break;
            }
          }
        if (ok) return [tx, ty];
      }
  return null;
}
