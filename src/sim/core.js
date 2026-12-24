// Règles du jeu : ordres, combat, construction, séparation, visibilité.
import { TS, MW, MH, NT, GRASS, TREE, WATER, DEF, UPG, BARM, B_ARM, BASE_SUPPLY, CONV } from '../config.js';
import { G, bus, terrain, wood, bmap, stump, deck, VIS, EXPL, ME, clamp, tIdx, tileOf } from './state.js';
import { inc, mark, spend } from './stats.js';
import {
  passable,
  findPath,
  goalRect,
  goalEnt,
  moveAlong,
  approach,
  steer,
  nearestFree,
  lineClear,
  lastReached,
} from './path.js';
// ---- Grille spatiale : voisinage en O(voisins) au lieu de O(unités) ----
const CELL = 64,
  GW = Math.ceil((MW * TS) / CELL),
  GH = Math.ceil((MH * TS) / CELL),
  head = new Int32Array(GW * GH);
let nxt = new Int32Array(256);
export const units = [],
  blds = [];
export function rebuildGrid() {
  units.length = 0;
  blds.length = 0;
  head.fill(-1);
  for (const e of G.ents) {
    if (e.dead) continue;
    if (e.isB) {
      blds.push(e);
      continue;
    }
    const i = units.length;
    units.push(e);
    if (i >= nxt.length) {
      const n = new Int32Array(nxt.length * 2);
      n.set(nxt);
      nxt = n;
    }
    const c = clamp((e.y / CELL) | 0, 0, GH - 1) * GW + clamp((e.x / CELL) | 0, 0, GW - 1);
    nxt[i] = head[c];
    head[c] = i;
  }
}
// Les cases voisines sont élargies d'une demi-unité : une unité a pu bouger depuis la reconstruction.
export function near(x, y, r, cb) {
  r += 8;
  const x0 = clamp(((x - r) / CELL) | 0, 0, GW - 1),
    x1 = clamp(((x + r) / CELL) | 0, 0, GW - 1),
    y0 = clamp(((y - r) / CELL) | 0, 0, GH - 1),
    y1 = clamp(((y + r) / CELL) | 0, 0, GH - 1);
  for (let cy = y0; cy <= y1; cy++)
    for (let cx = x0; cx <= x1; cx++) for (let i = head[cy * GW + cx]; i >= 0; i = nxt[i]) cb(units[i]);
}
export const lvl = (team, k) => G.upg[team][k] || 0;
export function upCost(team, k) {
  const l = lvl(team, k),
    c = UPG[k].cost;
  const g = UPG[k].grow || 1.1;
  return [Math.round(c[0] * g ** l), Math.round(c[1] * g ** l)];
}
export function costOf(team, k) {
  return DEF[k] ? DEF[k].cost : upCost(team, k);
}
export function armOf(t) {
  return t.isB ? B_ARM[t.kind] || BARM : DEF[t.kind].arm + lvl(t.team, 'upArm');
}
export function carryAmt(u, type) {
  const b = 10 * 1.1 ** lvl(u.team, type === 'g' ? 'upPick' : 'upAxe');
  return Math.round(b * (G.ai && u.team === 1 ? G.cfg.mult : 1));
}
/** Vie maximale d'un type pour un camp, recherches de l'Académie comprises. */
export function maxHp(kind, team) {
  const d = DEF[kind];
  return Math.round(d.hp * (team > 1 ? 1 : d.B ? 1 + 0.2 * lvl(team, 'upArch') : 1 + 0.2 * lvl(team, 'upHp')));
}
/** Remet la vie maximale à jour en gardant la proportion de vie restante. */
export function refit(e) {
  const m = maxHp(e.kind, e.team);
  if (m === e.maxhp) return;
  e.hp *= m / e.maxhp;
  e.maxhp = m;
}
/** Paysans, moines et dirigeables ne partent pas au combat d'eux-mêmes. */
export const civil = (k) => k === 'worker' || k === 'monk' || k === 'airship';
export const isAir = (e) => !!DEF[e.kind].air;
/** Un engin volant n'est à portée que de ceux qui tirent. */
export const canHit = (u, t) => !isAir(t) || !!DEF[u.kind].proj;
export function newEnt(o) {
  o.id = G.nid++;
  G.ents.push(o);
  G.byId.set(o.id, o);
  return o;
}
export function mkUnit(kind, team, x, y) {
  const d = DEF[kind],
    hp = maxHp(kind, team);
  return newEnt({
    kind,
    team,
    isB: false,
    x,
    y,
    px: x,
    py: y,
    r: d.r,
    hp,
    maxhp: hp,
    order: { t: 'idle' },
    path: null,
    pi: 0,
    cd: 0,
    dir: team ? 2.4 : -0.7,
    dist: 0,
    atkAt: -99,
    carry: null,
    moving: false,
    working: false,
    flash: 0,
    rp: 0,
    scan: Math.random() * 0.3,
    stuckT: 0,
    sx0: x,
    sy0: y,
    fail: 0,
    inside: false,
    react: 0,
    side: 0,
    cv: 0,
    rest: 0,
    until: 0,
    src: 0,
    oq: [],
  });
}
const blank = (kind, team, tx, ty, done) => {
  const d = DEF[kind],
    hp = maxHp(kind, team);
  return {
    kind,
    team,
    isB: true,
    tx,
    ty,
    w: d.w,
    h: d.h,
    x: (tx + d.w / 2) * TS,
    y: (ty + d.h / 2) * TS,
    r: (d.w * TS) / 2,
    hp: done ? hp : Math.max(1, (hp * 0.1) | 0),
    maxhp: hp,
    done,
    prog: done ? 1 : 0,
    queue: [],
    qp: 0,
    rally: null,
    cd: 0,
    flash: 0,
    seen: 0,
    gold: 0,
    plan: false,
  };
};
/** Pont achevé : la case d'eau s'ouvre au passage. */
const openDeck = (b) => {
  freeB(b);
  deck[tIdx(b.tx, b.ty)] = 1;
};
const occupy = (b) => { for (let y = b.ty; y < b.ty + b.h; y++) for (let x = b.tx; x < b.tx + b.w; x++) bmap[tIdx(x, y)] = b.id; };
export function mkBuilding(kind, team, tx, ty, done) {
  const b = newEnt(blank(kind, team, tx, ty, done));
  occupy(b);
  if (done && kind === 'bridge') openDeck(b);
  return b;
}
// ---- Plans : bâtiments posés mais pas commencés. Ils vivent dans G.plans, hors de G.ents :
// aucune collision, aucune vision, invisibles pour l'adversaire jusqu'au premier coup de marteau.
export function mkPlan(kind, team, tx, ty) {
  const b = blank(kind, team, tx, ty, false);
  b.plan = true;
  b.id = G.nid++;
  G.plans.push(b);
  G.byId.set(b.id, b);
  return b;
}
export function dropPlan(b, back = 1) {
  if (!b.plan || b.dead) return;
  b.dead = true;
  G.plans = G.plans.filter((p) => p !== b);
  G.byId.delete(b.id);
  if (back) refund(b.team, DEF[b.kind].cost, back, 'b');
  freeBuilders(b);
}
/** Premier coup de marteau : le plan devient un chantier réel. */
export function raise(b) {
  b.plan = false;
  G.plans = G.plans.filter((p) => p !== b);
  b.maxhp = maxHp(b.kind, b.team);
  b.hp = Math.max(1, (b.maxhp * 0.1) | 0);
  G.ents.push(b);
  occupy(b);
  if (seeEnt(b)) bus.built(b);
  pushOut(b);
}
export function freeBuilders(b) {
  for (const u of G.ents) {
    if (u.dead || u.isB) continue;
    if (u.oq.length) u.oq = u.oq.filter((o) => o.b !== b);
    if (u.order.t === 'build' && u.order.b === b) setOrder(u, { t: 'idle' });
  }
}
export function freeB(b) {
  for (let y = b.ty; y < b.ty + b.h; y++)
    for (let x = b.tx; x < b.tx + b.w; x++) if (bmap[tIdx(x, y)] === b.id) bmap[tIdx(x, y)] = 0;
}
export function edgeDist(u, e) {
  const ur = u.isB ? 0 : u.r * 0.5;
  if (e.isB) {
    const x0 = e.tx * TS,
      y0 = e.ty * TS,
      x1 = x0 + e.w * TS,
      y1 = y0 + e.h * TS,
      cx = clamp(u.x, x0, x1),
      cy = clamp(u.y, y0, y1);
    return Math.hypot(u.x - cx, u.y - cy) - ur;
  }
  return Math.hypot(u.x - e.x, u.y - e.y) - e.r - ur;
}
export function rectDist(u, tx, ty, w, h) {
  const x0 = tx * TS,
    y0 = ty * TS,
    cx = clamp(u.x, x0, x0 + w * TS),
    cy = clamp(u.y, y0, y0 + h * TS);
  return Math.hypot(u.x - cx, u.y - cy) - u.r * 0.5;
}
export function seeEnt(e, t = ME) {
  if (e.team === t) return true;
  const vis = VIS[t];
  if (e.isB) {
    for (let y = e.ty; y < e.ty + e.h; y++) for (let x = e.tx; x < e.tx + e.w; x++) if (vis[tIdx(x, y)]) return true;
    return false;
  }
  return !!vis[tIdx(tileOf(e.x), tileOf(e.y))];
}
// L'IA joue sans brouillard ; deux joueurs humains sont logés à la même enseigne.
export const canSee = (team, e) => (G.ai && team === 1) || seeEnt(e, team);
export const seenBy = (e, t = ME) => !!((e.seen >> t) & 1);
const tell = (team, t, cls) => bus.msg(t, cls, team);
export function atkOf(u, t) {
  const d = DEF[u.kind];
  if (!d.atk) return 0;
  const a = d.atk + (!u.isB ? lvl(u.team, 'upAtk') : 0);
  return Math.round(a * (d.proj ? 1 + 0.2 * lvl(u.team, 'upFire') : 1) * 10) / 10 + (t && d.bonus && d.bonus === t.kind ? 1 : 0);
}
export function supply(team) {
  let cap = BASE_SUPPLY,
    used = 0;
  for (const e of G.ents) {
    if (e.dead || e.team !== team) continue;
    if (e.isB) {
      if (e.done && DEF[e.kind].supply) cap += DEF[e.kind].supply;
      for (const q of e.queue) if (DEF[q]) used += DEF[q].sup;
    } else used += DEF[e.kind].sup;
  }
  return { cap: Math.min(100, cap), used };
}
export function hasBuilt(team, k) {
  return G.ents.some((e) => !e.dead && e.team === team && e.kind === k && e.done);
}
/** Prérequis manquants, en clair (« Dépôt, Forge »), ou une chaîne vide. */
export function missing(team, k) {
  return [].concat((DEF[k] || UPG[k]).req || []).filter((r) => !hasBuilt(team, r)).map((r) => DEF[r].name).join(', ');
}
export const reqMet = (team, k) => !missing(team, k);
export function afford(team, c) {
  return G.res[team][0] >= c[0] && G.res[team][1] >= c[1];
}
/** cat : poste de dépense pour les statistiques (u unités, b bâtiments, r recherches, m réparations). */
export function pay(team, c, cat) {
  spend(team, cat, c);
  G.res[team][0] -= c[0];
  G.res[team][1] -= c[1];
}
export function refund(team, c, f = 1, cat) {
  spend(team, cat, c, -f);
  G.res[team][0] += Math.round(c[0] * f);
  G.res[team][1] += Math.round(c[1] * f);
}
export function lackMsg(c, team = ME) {
  return G.res[team][0] < c[0] ? 'Pas assez d’or.' : 'Pas assez de bois.';
}
export function nearestDrop(u) {
  let b = null,
    bd = 1e9;
  for (const e of G.ents)
    if (!e.dead && e.isB && e.team === u.team && e.done && DEF[e.kind].drop) {
      const d = edgeDist(u, e);
      if (d < bd) {
        bd = d;
        b = e;
      }
    }
  return b;
}
export function findTree(tx, ty, maxR = 14, excl) {
  for (let r = 0; r <= maxR; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = tx + dx,
          y = ty + dy;
        if (x < 1 || y < 1 || x >= MW - 1 || y >= MH - 1) continue;
        const i = tIdx(x, y);
        if (terrain[i] !== TREE || (excl && excl.has(i))) continue;
        if (passable(x + 1, y) || passable(x - 1, y) || passable(x, y + 1) || passable(x, y - 1)) return i;
      }
  return null;
}
export function findMineNear(x, y, maxD) {
  let m = null,
    bd = maxD;
  for (const e of G.ents)
    if (!e.dead && e.kind === 'mine') {
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bd) {
        bd = d;
        m = e;
      }
    }
  return m;
}
// ---- Ordres ----
export function setOrder(u, o) {
  const p = u.order;
  if (u.inside) exitMine(u, p.mine);
  u.order = o;
  u.path = null;
  u.pi = 0;
  u.fail = 0;
  u.pmode = null;
  u.working = false;
  u.hit = 0;
}
export function clearQ(u) {
  u.oq = [];
}
export function issue(u, o, shift) {
  if (shift && ((u.order.t !== 'idle' && u.order.t !== 'hold') || u.oq.length)) {
    u.oq.push(o);
    return;
  }
  clearQ(u);
  setOrder(u, o);
}
export function exitMine(u, m) {
  u.inside = false;
  if (!m) return;
  const drop = nearestDrop(u);
  const tx = drop ? drop.x : u.x,
    ty = drop ? drop.y : u.y;
  let best = null,
    bd = 1e9;
  for (let y = m.ty - 1; y <= m.ty + m.h; y++)
    for (let x = m.tx - 1; x <= m.tx + m.w; x++) {
      if (!passable(x, y)) continue;
      const d = Math.hypot((x + 0.5) * TS - tx, (y + 0.5) * TS - ty);
      if (d < bd) {
        bd = d;
        best = [x, y];
      }
    }
  if (!best) best = nearestFree(tileOf(m.x), tileOf(m.y)) || [tileOf(u.x), tileOf(u.y)];
  u.x = (best[0] + 0.5) * TS;
  u.y = (best[1] + 0.5) * TS;
  u.px = u.x;
  u.py = u.y;
}
export function findEnemy(u, rad) {
  let best = null,
    bs = 1e9;
  near(u.x, u.y, rad + 16, (e) => {
    if (e.dead || e.team === u.team || e.inside) return;
    const dd = edgeDist(u, e);
    if (dd > rad || !canHit(u, e) || !canSee(u.team, e)) return;
    let sc = dd + (e.kind === 'worker' ? TS : 0);
    // De lui-même, un servant de catapulte évite de tirer dans la mêlée.
    if (u.kind === 'catapult' && !isAir(e)) near(e.x, e.y, TS, (a) => { if (a.team === u.team && !a.dead && !isAir(a) && Math.hypot(a.x - e.x, a.y - e.y) < TS) sc += 4 * TS; });
    if (sc < bs) {
      bs = sc;
      best = e;
    }
  });
  for (const e of blds) {
    if (e.dead || e.team === u.team || e.team === 2 || e.kind === 'bridge') continue;
    const dd = edgeDist(u, e);
    if (dd > rad || !canSee(u.team, e)) continue;
    const sc = dd + (DEF[e.kind].atk ? 2 : 5) * TS;
    if (sc < bs) {
      bs = sc;
      best = e;
    }
  }
  return best;
}
export function strike(u, t, d) {
  u.dir = Math.atan2(t.y - u.y, t.x - u.x);
  if (u.cd <= 0) {
    u.cd = d.cd;
    u.atkAt = G.time;
    if (d.proj) shoot(u, t, d);
    else {
      hurt(t, atkOf(u, t), u);
      bus.fx('spark', t.x, t.y, t);
    }
  }
}
export function engage(u, t, dt, d) {
  const ed = edgeDist(u, t);
  if (ed <= d.rng * TS + 3) {
    u.path = null;
    u.pmode = null;
    strike(u, t, d);
    return;
  }
  if (u.order.t === 'hold') return;
  if (u.pmode !== 'chase') {
    u.path = null;
    u.pmode = 'chase';
  }
  u.rp -= dt;
  if (!u.path || (u.rp <= 0 && !t.isB)) {
    const np = findPath(u, goalEnt(t, Math.max(1.5, d.rng - 0.3)), t.x / TS, t.y / TS);
    if (np) {
      u.path = np;
      u.pi = 0;
      u.rp = 0.8;
    }
  }
  if (u.path && moveAlong(u, dt, d.spd)) {
    if (lineClear(u.x, u.y, t.x, t.y) || !t.isB) steer(u, t.x, t.y, d.spd * dt);
    if (t.isB && u.rp <= 0) u.path = null;
  }
}
export function updUnit(u, dt) {
  const d = DEF[u.kind];
  u.cd -= dt;
  u.flash = Math.max(0, u.flash - dt);
  u.moving = false;
  u.working = false;
  u.react -= dt;
  u.stuckT += dt;
  if (u.stuckT > 1.2) {
    if (u.path && u.pi < u.path.length && Math.hypot(u.x - u.sx0, u.y - u.sy0) < 5) {
      u.path = null;
      u.fail++;
    }
    u.sx0 = u.x;
    u.sy0 = u.y;
    u.stuckT = 0;
  }
  if (u.until && G.time >= u.until) return expire(u);
  if (d.air) return fly(u, dt, d);
  const o = u.order;
  // La cible vient d'être convertie : elle est des nôtres.
  if (u.kind !== 'monk' && o.tgt && o.tgt.team === u.team) {
    if (o.t === 'attack') setOrder(u, { t: 'idle' });
    else o.tgt = null;
  }
  if (u.kind === 'monk' && monk(u, dt, d)) return;
  switch (u.order.t) {
    case 'idle':
      u.fail = 0;
      if (u.oq.length) {
        setOrder(u, u.oq.shift());
        break;
      }
      if (!civil(u.kind) && (u.scan -= dt) <= 0) {
        u.scan = 0.35;
        const e = findEnemy(u, d.sight * TS);
        if (e) setOrder(u, { t: 'amove', x: u.x, y: u.y, tgt: e, guard: true, ox: u.x, oy: u.y });
      }
      break;
    case 'hold':
      if ((u.scan -= dt) <= 0) {
        u.scan = 0.3;
        if (!o.tgt || o.tgt.dead || edgeDist(u, o.tgt) > d.rng * TS + 4) o.tgt = findEnemy(u, d.rng * TS + 4);
      }
      if (o.tgt && !o.tgt.dead && edgeDist(u, o.tgt) <= d.rng * TS + 4) strike(u, o.tgt, d);
      break;
    case 'move': {
      if (!u.path) {
        const tx = tileOf(o.x),
          ty = tileOf(o.y);
        const np = findPath(u, (x, y) => x === tx && y === ty, tx, ty);
        if (np) {
          if (lastReached) np.push([o.x, o.y]);
          u.path = np;
          u.pi = 0;
        } else break;
      }
      if (moveAlong(u, dt, d.spd)) {
        if (Math.hypot(u.x - o.x, u.y - o.y) < 22 || u.fail > 2) setOrder(u, { t: 'idle' });
        else {
          u.path = null;
          u.fail++;
        }
      }
      if (u.fail > 5) setOrder(u, { t: 'idle' });
      break;
    }
    case 'amove': {
      if (o.tgt && (o.tgt.dead || o.tgt.inside || !canSee(u.team, o.tgt))) o.tgt = null;
      if (o.guard && o.tgt && Math.hypot(u.x - o.ox, u.y - o.oy) > 8 * TS) {
        o.tgt = null;
        o.giveup = true;
      }
      if (!o.tgt && !o.giveup && d.atk && (u.scan -= dt) <= 0) {
        u.scan = 0.35;
        const e = findEnemy(u, d.sight * TS);
        if (e) {
          o.tgt = e;
          u.path = null;
        }
      }
      if (o.tgt) {
        engage(u, o.tgt, dt, d);
        break;
      }
      if (u.pmode !== 'dest') {
        u.path = null;
        u.pmode = 'dest';
      }
      const tx = tileOf(o.x),
        ty = tileOf(o.y);
      if (!u.path) {
        const np = findPath(u, goalRect(tx, ty, 1, 1, 1.5), tx, ty);
        if (np) {
          u.path = np;
          u.pi = 0;
        } else break;
      }
      if (moveAlong(u, dt, d.spd)) {
        if (Math.hypot(u.x - o.x, u.y - o.y) < 1.8 * TS || u.fail > 2) setOrder(u, { t: 'idle' });
        else {
          u.path = null;
          u.fail++;
        }
      }
      if (u.fail > 5) setOrder(u, { t: 'idle' });
      break;
    }
    case 'attack':
      if (o.tgt.dead || (!o.tgt.isB && !canSee(u.team, o.tgt)) || o.tgt.inside) {
        setOrder(u, { t: 'idle' });
        break;
      }
      engage(u, o.tgt, dt, d);
      break;
    case 'gather':
      gather(u, o, dt, d);
      break;
    case 'build':
      build(u, o, dt, d);
      break;
    case 'ground':
      shell(u, o, dt, d);
      break;
  }
}
/** Vol en ligne droite, au-dessus de tout. */
function fly(u, dt, d) {
  const o = u.order;
  if (o.t === 'move' || o.t === 'amove') {
    const dx = o.x - u.x,
      dy = o.y - u.y,
      D = Math.hypot(dx, dy),
      s = d.spd * dt;
    if (D > 6) u.dir = Math.atan2(dy, dx);
    u.moving = true;
    if (D <= s) {
      u.x = o.x;
      u.y = o.y;
      setOrder(u, { t: 'idle' });
    } else {
      u.x += (dx / D) * s;
      u.y += (dy / D) * s;
    }
  } else if (o.t !== 'hold' && u.oq.length) setOrder(u, u.oq.shift());
  else if (o.t !== 'hold' && o.t !== 'idle') setOrder(u, { t: 'idle' });
}
/** Tir forcé sur un point du sol, répété jusqu'au prochain ordre. */
function shell(u, o, dt, d) {
  if (Math.hypot(o.x - u.x, o.y - u.y) <= d.rng * TS) {
    u.path = null;
    strike(u, { x: o.x, y: o.y, isB: false, low: true, kind: 'worker' }, d);
    return;
  }
  if (!u.path) {
    const tx = tileOf(o.x),
      ty = tileOf(o.y),
      np = findPath(u, goalRect(tx, ty, 1, 1, d.rng - 0.7), tx, ty);
    if (np) {
      u.path = np;
      u.pi = 0;
    } else return;
  }
  if (moveAlong(u, dt, d.spd)) {
    u.path = null;
    if (++u.fail > 4) {
      tell(u.team, 'La catapulte ne peut pas s’approcher à portée.', 'bad');
      setOrder(u, { t: 'idle' });
    }
  }
}
/** Le milicien a fait son temps. */
function expire(u) {
  const S = G.stats[u.team];
  kill(u);
  S.lost--;
  S.ls[u.kind]--;
  S.gone++;
}
/** Miliciens d'une tour, vivants ou en préparation. */
export const militiaOf = (b) => b.queue.filter((q) => q === 'militia').length + G.ents.filter((e) => e.src === b.id && !e.dead && e.team === b.team).length;
export function gather(u, o, dt, d) {
  if (o.ph === 'ret') {
    if (!u.carry) {
      o.ph = 'go';
      return;
    }
    let dr = o.drop && !o.drop.dead ? o.drop : null;
    if (!dr) {
      dr = nearestDrop(u);
      o.drop = dr;
      u.path = null;
    }
    if (!dr) {
      setOrder(u, { t: 'idle' });
      return;
    }
    if (edgeDist(u, dr) <= 22) {
      G.res[u.team][u.carry.t === 'g' ? 0 : 1] += u.carry.n;
      G.stats[u.team][u.carry.t === 'g' ? 'gold' : 'wood'] += u.carry.n;
      u.carry = null;
      o.ph = 'go';
      o.drop = null;
      u.path = null;
      u.fail = 0;
      if ((!o.mine && o.tree == null) || u.oq.length) setOrder(u, { t: 'idle' });
      return;
    }
    if (!u.path) {
      const np = findPath(u, goalEnt(dr, 1.5), dr.x / TS, dr.y / TS);
      if (np) {
        u.path = np;
        u.pi = 0;
      } else return;
    }
    if (moveAlong(u, dt, d.spd) && edgeDist(u, dr) > 22) {
      approach(u, dt, d.spd, dr.tx * TS, dr.ty * TS, dr.w * TS, dr.h * TS);
      if (u.fail > 6) setOrder(u, { t: 'idle' });
    }
    return;
  }
  if (o.ph === 'work') {
    o.wt -= dt;
    if (!o.mine) u.working = true;
    if (o.mine && o.mine.dead) {
      exitMine(u, o.mine);
      o.ph = 'go';
      u.path = null;
      return;
    }
    if (o.wt <= 0) {
      if (o.mine) {
        const m = o.mine,
          n = Math.min(carryAmt(u, 'g'), Math.max(1, m.gold));
        m.gold -= n;
        u.carry = { t: 'g', n };
        exitMine(u, m);
        if (m.gold <= 0) kill(m);
      } else {
        if (terrain[o.tree] === TREE) {
          const n = Math.min(carryAmt(u, 'w'), wood[o.tree]);
          wood[o.tree] = Math.max(0, wood[o.tree] - n);
          u.carry = { t: 'w', n };
          if (wood[o.tree] <= 0) clearTree(o.tree);
        }
      }
      o.ph = 'ret';
      u.path = null;
      u.fail = 0;
    }
    return;
  }
  // phase 'go'
  if (u.carry) {
    o.ph = 'ret';
    u.path = null;
    return;
  }
  let tgt = null;
  if (o.mine) {
    if (o.mine.dead) {
      const m = findMineNear(o.mine.x, o.mine.y, 14 * TS);
      if (!m) {
        setOrder(u, { t: 'idle' });
        return;
      }
      o.mine = m;
      u.path = null;
    }
    tgt = o.mine;
  } else if (o.tree != null) {
    if (terrain[o.tree] !== TREE) {
      const t = findTree(o.tree % MW, (o.tree / MW) | 0, 10);
      if (t == null) {
        setOrder(u, { t: 'idle' });
        return;
      }
      o.tree = t;
      u.path = null;
    }
  } else {
    setOrder(u, { t: 'idle' });
    return;
  }
  const dist = tgt ? edgeDist(u, tgt) : rectDist(u, o.tree % MW, (o.tree / MW) | 0, 1, 1);
  if (dist <= 22) {
    o.ph = 'work';
    u.path = null;
    if (tgt) {
      o.wt = 1.6;
      u.inside = true;
    } else {
      o.wt = 3;
      u.dir = Math.atan2((((o.tree / MW) | 0) + 0.5) * TS - u.y, ((o.tree % MW) + 0.5) * TS - u.x);
    }
    return;
  }
  if (!u.path) {
    const g = tgt ? goalEnt(tgt, 1.5) : goalRect(o.tree % MW, (o.tree / MW) | 0, 1, 1, 1.5);
    const np = findPath(u, g, tgt ? tgt.x / TS : o.tree % MW, tgt ? tgt.y / TS : (o.tree / MW) | 0);
    if (np) {
      u.path = np;
      u.pi = 0;
    } else return;
  }
  if (moveAlong(u, dt, d.spd)) {
    const dd = tgt ? edgeDist(u, tgt) : rectDist(u, o.tree % MW, (o.tree / MW) | 0, 1, 1);
    if (dd > 22) {
      const f0 = u.fail;
      if (tgt) approach(u, dt, d.spd, tgt.tx * TS, tgt.ty * TS, tgt.w * TS, tgt.h * TS);
      else approach(u, dt, d.spd, (o.tree % MW) * TS, ((o.tree / MW) | 0) * TS, TS, TS);
      if (!tgt && u.fail > f0 && u.fail > 1) {
        const ex = new Set([o.tree]);
        const t = findTree(tileOf(u.x), tileOf(u.y), 8, ex);
        if (t != null) {
          o.tree = t;
          u.path = null;
        }
      }
      if (u.fail > 6) setOrder(u, { t: 'idle' });
    }
  }
}
export function clearTree(i) {
  terrain[i] = GRASS;
  wood[i] = 0;
  stump[i] = 1;
  bus.tree(i);
}
export function build(u, o, dt, d) {
  const b = o.b;
  if (b.dead || (b.done && !(o.rep && b.hp < b.maxhp))) {
    setOrder(u, { t: 'idle' });
    return;
  }
  const dd = DEF[b.kind],
    tx = b.tx,
    ty = b.ty;
  const dist = rectDist(u, tx, ty, dd.w, dd.h);
  if (dist > 22) {
    // Travée encore hors d'atteinte : on avance d'abord celle qui y mène.
    if (b.kind === 'bridge' && !ashore(b)) {
      const nx = [...G.plans, ...G.ents].filter((q) => q.kind === 'bridge' && q.team === u.team && !q.done && !q.dead && ashore(q)).sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0];
      if (nx) {
        u.oq.unshift(o);
        setOrder(u, { t: 'build', b: nx });
      } else {
        tell(u.team, 'Travée inaccessible : reliez d’abord le pont à la rive.', 'bad');
        setOrder(u, { t: 'idle' });
      }
      return;
    }
    if (!u.path) {
      const np = findPath(u, goalRect(tx, ty, dd.w, dd.h, 1.5), tx + dd.w / 2, ty + dd.h / 2);
      if (np) {
        u.path = np;
        u.pi = 0;
      } else return;
    }
    if (moveAlong(u, dt, d.spd) && rectDist(u, tx, ty, dd.w, dd.h) > 22) {
      approach(u, dt, d.spd, tx * TS, ty * TS, dd.w * TS, dd.h * TS);
      if (u.fail > 6) {
        tell(u.team, 'Le chantier est inaccessible.', 'bad');
        setOrder(u, { t: 'idle' });
      }
    }
    return;
  }
  u.working = true;
  u.path = null;
  u.dir = Math.atan2(b.y - u.y, b.x - u.x);
  if (b.done) {
    // Réparation : au rythme d'une construction, pour la moitié de son prix au prorata des dégâts.
    const k = dt / dd.time,
      c = dd.cost.map((v) => v * 0.5 * k);
    if (!afford(u.team, c)) {
      tell(u.team, 'Réparation interrompue : ressources insuffisantes.', 'bad');
      setOrder(u, { t: 'idle' });
      return;
    }
    pay(u.team, c, 'm');
    G.stats[u.team].mend += Math.min(b.maxhp - b.hp, b.maxhp * k);
    b.hp = Math.min(b.maxhp, b.hp + b.maxhp * k);
    return;
  }
  if (b.plan) {
    // Le geste d'abord : le chantier n'apparaît qu'au moment où le premier coup porte.
    u.hit += dt;
    if (u.hit < 0.6) return;
    if (!canPlace(b.kind, tx, ty, u.team, false)) {
      tell(u.team, 'Emplacement bloqué : construction annulée et remboursée.', 'bad');
      dropPlan(b);
      return;
    }
    raise(b);
    if (rectDist(u, tx, ty, dd.w, dd.h) > 22) return;
  }
  const T = DEF[b.kind].time;
  b.prog += dt / T;
  b.hp = Math.min(b.maxhp, b.hp + (b.maxhp * 0.9 * dt) / T);
  if (b.prog >= 1) {
    b.prog = 1;
    b.done = true;
    onBuilt(b);
    setOrder(u, { t: 'idle' });
  }
}
const ashore = (b) => { for (let y = b.ty - 1; y <= b.ty + 1; y++) for (let x = b.tx - 1; x <= b.tx + 1; x++) if (passable(x, y)) return true; return false; };
export function onBuilt(b) {
  if (b.kind === 'bridge') openDeck(b);
  const S = G.stats[b.team];
  if (!S.bt[b.kind]) mark(b.team, 'b', b.kind);
  inc(S.bt, b.kind);
  if (b.kind !== 'bridge') S.built++;
  tell(b.team, `${DEF[b.kind].name} : construction terminée.`, 'good');
}
export function pushOut(b) {
  for (const e of G.ents) {
    if (e.dead || e.isB || e.inside || isAir(e)) continue;
    const tx = tileOf(e.x),
      ty = tileOf(e.y);
    if (tx >= b.tx && tx < b.tx + b.w && ty >= b.ty && ty < b.ty + b.h) {
      const f = nearestFree(tx, ty);
      if (f) {
        e.x = (f[0] + 0.5) * TS;
        e.y = (f[1] + 0.5) * TS;
        e.px = e.x;
        e.py = e.y;
        e.path = null;
      }
    }
  }
}
export function canPlace(kind, tx, ty, team, checkExpl) {
  const d = DEF[kind];
  if (tx < 1 || ty < 1 || tx + d.w > MW - 1 || ty + d.h > MH - 1) return false;
  if (kind === 'bridge') {
    const i = tIdx(tx, ty);
    if (terrain[i] !== WATER || deck[i] || bmap[i] || (checkExpl && !EXPL[team][i])) return false;
    // À la pose, la travée doit toucher la rive ou une autre travée, même prévue.
    return !checkExpl || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => passable(tx + a, ty + b) || [...G.plans, ...G.ents].some((q) => q.kind === 'bridge' && !q.dead && q.team === team && q.tx === tx + a && q.ty === ty + b));
  }
  for (let y = ty; y < ty + d.h; y++)
    for (let x = tx; x < tx + d.w; x++) {
      const i = tIdx(x, y);
      if (terrain[i] !== GRASS || bmap[i]) return false;
      if (checkExpl && !EXPL[team][i]) return false;
    }
  for (const e of G.ents) {
    if (e.dead || e.isB || e.team === team || e.inside || isAir(e)) continue;
    const ex = tileOf(e.x),
      ey = tileOf(e.y);
    if (ex >= tx && ex < tx + d.w && ey >= ty && ey < ty + d.h) return false;
  }
  return true;
}
// ---- Bâtiments et combat ----
export function updBuilding(b, dt) {
  b.flash = Math.max(0, b.flash - dt);
  if (!b.done) return;
  const d = DEF[b.kind];
  if (b.queue.length) {
    const k = b.queue[0],
      T = (DEF[k] || UPG[k]).time;
    b.qp += dt;
    if (b.qp >= T) {
      b.qp = 0;
      b.queue.shift();
      if (UPG[k]) {
        G.upg[b.team][k] = lvl(b.team, k) + 1;
        mark(b.team, 'r', k, G.upg[b.team][k]);
        if (k === 'upHp' || k === 'upArch') for (const e of [...G.ents, ...G.plans]) if (!e.dead && e.team === b.team) refit(e);
        tell(b.team, `${UPG[k].name}${UPG[k].max > 1 ? ` niveau ${G.upg[b.team][k]}` : ''} : recherche terminée.`, 'good');
      } else spawnFrom(b, k);
    }
  }
  if (d.atk) {
    b.cd -= dt;
    if (b.cd <= 0) {
      let t = null,
        bd = 1e9;
      near(b.x, b.y, d.rng * TS + (b.w * TS) / 2, (e) => {
        if (e.dead || e.team === b.team || e.inside) return;
        const dd = Math.hypot(e.x - b.x, e.y - b.y) - (b.w * TS) / 2;
        if (dd <= d.rng * TS && dd < bd) {
          bd = dd;
          t = e;
        }
      });
      if (t) {
        b.cd = d.cd;
        shoot(b, t, d);
      }
    }
  }
  if (b.hp < b.maxhp * 0.5 && Math.random() < dt * 6) bus.fx('fire', b.x, b.y, b);
  if ((b.kind === 'forge' || b.queue.length) && Math.random() < dt * 2.5) bus.fx('smoke', b.x, b.y, b);
}
export function spawnFrom(b, k) {
  // Sans point de ralliement, on sort du côté que le joueur a sous les yeux.
  const s = b.team ? -1 : 1,
    rx = b.rally ? b.rally.x : b.x + s * TS * 2,
    ry = b.rally ? b.rally.y : b.y + s * TS * 3;
  let best = null,
    bd = 1e9;
  for (let r = 1; r <= 4 && !best; r++)
    for (let y = b.ty - r; y < b.ty + b.h + r; y++)
      for (let x = b.tx - r; x < b.tx + b.w + r; x++) {
        if (!passable(x, y)) continue;
        const dd = Math.hypot((x + 0.5) * TS - rx, (y + 0.5) * TS - ry);
        if (dd < bd) {
          bd = dd;
          best = [x, y];
        }
      }
  if (!best) best = nearestFree(b.tx, b.ty + b.h) || [b.tx, b.ty + b.h];
  const u = mkUnit(k, b.team, (best[0] + 0.5) * TS, (best[1] + 0.5) * TS);
  if (DEF[k].life) {
    u.until = G.time + DEF[k].life;
    u.src = b.id;
  }
  G.stats[b.team].made++;
  if (!G.stats[b.team].mk[k] && k !== 'worker') mark(b.team, 'u', k);
  inc(G.stats[b.team].mk, k);
  if (b.rally) {
    const R = b.rally;
    if (k === 'worker' && R.mine && !R.mine.dead) setOrder(u, { t: 'gather', mine: R.mine, ph: 'go' });
    else if (k === 'worker' && R.tree != null && terrain[R.tree] === TREE) setOrder(u, { t: 'gather', tree: R.tree, ph: 'go' });
    else setOrder(u, { t: 'move', x: R.x, y: R.y });
  }
}
export function shoot(src, t, d) {
  const sx = src.x,
    sy = src.y - (src.isB ? 36 : 8);
  const tx = t.x,
    ty = t.y - (t.isB || d.proj === 'stone' ? 0 : 4);
  const dist = Math.hypot(tx - sx, ty - sy);
  const sp = d.proj === 'stone' ? 230 : 420;
  G.proj.push({
    k: d.proj,
    x: sx,
    y: sy,
    sx,
    sy,
    tx,
    ty,
    t: 0,
    T: Math.max(0.12, dist / sp),
    tgt: t,
    dmg: atkOf(src, d.proj === 'arrow' ? t : null),
    air: !t.low && isAir(t),
    fire: lvl(src.team, 'upFire') > 0,
    team: src.team,
    att: src,
    splash: d.splash || 0,
    bonusB: d.bonusB || 1,
  });
}
export function updProj(dt) {
  for (const p of G.proj) {
    p.t += dt;
    if (p.k === 'arrow' && p.tgt && !p.tgt.dead) {
      p.tx = p.tgt.x;
      p.ty = p.tgt.y - (p.tgt.isB ? 0 : 4);
    }
    const f = Math.min(1, p.t / p.T);
    p.x = p.sx + (p.tx - p.sx) * f;
    p.y = p.sy + (p.ty - p.sy) * f;
    p.h = p.k === 'stone' ? Math.sin(f * Math.PI) * Math.min(70, p.T * 90) : Math.sin(f * Math.PI) * 10;
    if (f >= 1) {
      p.done = true;
      if (p.k === 'arrow') {
        if (p.tgt && !p.tgt.dead && p.tgt.team !== p.team) hurt(p.tgt, p.dmg, p.att);
      } else {
        for (const e of G.ents) {
          // La pierre ne choisit pas : amis et ennemis, de 100 % au point d'impact à 0 % à une case.
          if (e.dead || e.team === 2 || e.inside || isAir(e) !== p.air) continue;
          const dd = e.isB ? edgeDist({ x: p.tx, y: p.ty, r: 0, isB: false }, e) : Math.hypot(e.x - p.tx, e.y - p.ty),
            k = 1 - dd / (p.splash * TS);
          if (k > 0) hurt(e, p.dmg * (e.isB ? p.bonusB : 1) * k, p.att);
        }
        bus.fx(p.air ? 'burst' : 'impact', p.tx, p.ty);
      }
    }
  }
  G.proj = G.proj.filter((p) => !p.done);
}
export function hurt(t, amount, att) {
  if (t.dead || t.kind === 'mine') return;
  const dmg = (amount * (0.85 + Math.random() * 0.15) * 100) / (100 + armOf(t));
  const real = Math.min(dmg, Math.max(0, t.hp)), foe = att && att.team === 1 - t.team;
  if (foe) {
    const S = G.stats[att.team];
    if (!S.dmg && !G.stats[t.team].dmg) mark(att.team, 'f', t.kind);
    S.dmg += real;
    if (t.isB) S.dmgB += real;
    G.stats[t.team].hit += real;
  }
  t.hp -= dmg;
  t.flash = 0.12;
  if (!att || att.team !== t.team) alertAt(t);
  if (att && !att.dead && att.team !== t.team) react(t, att);
  if (t.hp <= 0) kill(t, att);
}
export function react(t, att) {
  if (t.isB || t.react > 0) return;
  t.react = 1;
  const list = [t];
  near(t.x, t.y, 7 * TS, (e) => {
    if (
      !e.dead &&
      e.team === t.team &&
      e !== t &&
      !civil(e.kind) &&
      e.order.t === 'idle' &&
      Math.hypot(e.x - t.x, e.y - t.y) < 7 * TS
    )
      list.push(e);
  });
  for (const e of list) {
    if (civil(e.kind) || e.dead) continue;
    const o = e.order.t;
    if (o === 'idle' || (o === 'amove' && !e.order.tgt))
      setOrder(e, { t: 'amove', x: e.x, y: e.y, tgt: att, guard: o === 'idle', ox: e.x, oy: e.y });
  }
}
export function kill(e, att) {
  if (e.dead) return;
  e.dead = true;
  if (e.isB) {
    freeB(e);
    if (e.kind === 'bridge') {
      deck[tIdx(e.tx, e.ty)] = 0;
      bus.fx('splash', e.x, e.y, e);
      inc(G.stats[e.team].bl, 'bridge');
      inc(G.stats[1 - e.team].rz, 'bridge');
      for (const u of G.ents) if (!u.dead && !u.isB && !u.inside && !isAir(u) && tileOf(u.x) === e.tx && tileOf(u.y) === e.ty) kill(u, att);
      return;
    }
    if (e.kind !== 'mine') {
      decal({ k: 'rubble', x: e.x, y: e.y, w: e.w, t: 30, id: e.id, team: e.team });
      bus.fx('collapse', e.x, e.y, e);
    } else for (const t of [0, 1]) if (EXPL[t][tIdx(e.tx, e.ty)]) tell(t, 'Une mine d’or est épuisée.');
  } else {
    clearQ(e);
    decal({ k: 'corpse', kind: e.kind, x: e.x, y: e.y, dir: e.dir, t: 12, at: G.time, team: e.team, id: e.id });
  }
  if (e.team === 2) return;
  if (!e.isB) {
    const S = G.stats[e.team], F = G.stats[1 - e.team];
    S.lost++;
    inc(S.ls, e.kind);
    if (att && att.team === 1 - e.team) {
      F.kills++;
      inc(F.kl, e.kind);
    } else if (att) S.own++;
  } else {
    const S = G.stats[e.team], F = G.stats[1 - e.team];
    F.razed++;
    inc(F.rz, e.kind);
    S.bLost++;
    inc(S.bl, e.kind);
    mark(1 - e.team, 'd', e.kind);
  }
}
function decal(d) {
  G.decals.push(d);
  bus.decal(d);
}
export function alertAt(t) {
  if (t.team === 2) return;
  // L'alerte ne sonne qu'après 10 secondes sans le moindre dégât reçu.
  const calm = G.time - G.hurtT[t.team] >= 10;
  G.hurtT[t.team] = G.time;
  if (calm) {
    G.alertT[t.team] = G.time;
    tell(t.team, 'Vous êtes attaqué !', 'bad');
    bus.alert(t.team, t.x, t.y, true);
  } else if (G.time - G.alertT[t.team] > 3) {
    G.alertT[t.team] = G.time;
    bus.alert(t.team, t.x, t.y, false);
  }
}
// ---- Moines ----
/** Allié blessé le plus proche, combattants d'abord. */
export function findWounded(u, rad) {
  let best = null,
    bs = 1e9;
  near(u.x, u.y, rad, (e) => {
    if (e === u || e.dead || e.inside || isAir(e) || e.team !== u.team || e.hp > e.maxhp - 1) return;
    const d = Math.hypot(e.x - u.x, e.y - u.y);
    if (d > rad) return;
    const s = d + (e.hp / e.maxhp) * 3 * TS;
    if (s < bs) (bs = s), (best = e);
  });
  return best;
}
/** S'approche à portée d'une unité. Renvoie true une fois à portée. */
function closeIn(u, t, r, dt, d) {
  if (Math.hypot(t.x - u.x, t.y - u.y) <= r) {
    u.path = null;
    return true;
  }
  u.rp -= dt;
  if (!u.path || u.rp <= 0) {
    const np = findPath(u, goalEnt(t, Math.max(1, r / TS - 0.7)), t.x / TS, t.y / TS);
    if (np) {
      u.path = np;
      u.pi = 0;
      u.rp = 0.6;
    }
  }
  if (u.path && moveAlong(u, dt, d.spd)) steer(u, t.x, t.y, d.spd * dt);
  return false;
}
function mend(u, t, dt, d) {
  u.working = true;
  u.dir = Math.atan2(t.y - u.y, t.x - u.x);
  G.stats[u.team].heal += Math.min(t.maxhp - t.hp, d.heal * dt);
  t.hp = Math.min(t.maxhp, t.hp + d.heal * dt);
  if (u.cd <= 0) {
    u.cd = 0.45;
    bus.fx('heal', t.x, t.y, t);
  }
}
/** Ordres propres au moine. Renvoie true si le pas est entièrement traité ici. */
function monk(u, dt, d) {
  const o = u.order,
    R = d.rng * TS;
  if (o.t === 'convert') {
    convert(u, o, dt, d);
    return true;
  }
  if (o.t === 'heal') {
    const t = o.tgt;
    if (t.dead || t.team !== u.team || (!t.inside && t.hp >= t.maxhp)) {
      setOrder(u, o.back && !u.oq.length ? o.back : { t: 'idle' });
      return true;
    }
    if (!t.inside && closeIn(u, t, R, dt, d)) mend(u, t, dt, d);
    return true;
  }
  // Au repos, en marche d'attaque ou en position tenue, il soigne ceux qui en ont besoin autour de lui.
  if (o.t !== 'idle' && o.t !== 'amove' && o.t !== 'hold') return false;
  if (o.t === 'idle' && u.oq.length) return false;
  if ((u.scan -= dt) <= 0) {
    u.scan = 0.4;
    const w = findWounded(u, o.t === 'hold' ? R : d.sight * TS);
    if (w && o.t !== 'hold') {
      setOrder(u, { t: 'heal', tgt: w, back: o.t === 'amove' ? { t: 'amove', x: o.x, y: o.y } : { t: 'idle' } });
      return true;
    }
    if (o.t === 'hold') o.tgt = w;
  }
  if (o.t !== 'hold') return false;
  if (o.tgt && !o.tgt.dead && !o.tgt.inside && o.tgt.team === u.team && o.tgt.hp < o.tgt.maxhp && Math.hypot(o.tgt.x - u.x, o.tgt.y - u.y) <= R) mend(u, o.tgt, dt, d);
  else o.tgt = null;
  return true;
}
/** Peut-il tenter une conversion ? Renvoie la raison du refus, ou null. */
export function convRefusal(u) {
  if (!lvl(u.team, 'upConv')) return 'Recherchez d’abord la conversion à l’église (1000 or).';
  if (u.rest > G.time) return `Ce moine doit encore se recueillir ${Math.ceil(u.rest - G.time)} s.`;
  return null;
}
/** 4 s cumulées à moins de 6 m ; entre 6 et 12 m la jauge attend ; au-delà de 12 m elle est perdue. */
function convert(u, o, dt, d) {
  const t = o.tgt;
  if (t.dead || t.team === u.team || !canSee(u.team, t) || convRefusal(u)) {
    setOrder(u, { t: 'idle' });
    return;
  }
  const D = t.inside ? 1e9 : Math.hypot(t.x - u.x, t.y - u.y);
  if (D > CONV.far) o.p = 0;
  if (closeIn(u, t, CONV.near - 4, dt, d) || D <= CONV.near) {
    u.working = true;
    u.dir = Math.atan2(t.y - u.y, t.x - u.x);
    const beat = Math.floor(o.p / CONV.beat + 1e-6);
    o.p += dt;
    const now = Math.floor(o.p / CONV.beat + 1e-6);
    if (now > beat) bus.cue('conv', t.x, t.y, now); // une syllabe toutes les 0,5 s acquises
    if (u.cd <= 0) {
      u.cd = 0.3;
      bus.fx('conv', t.x, t.y, t);
    }
  }
  if (o.p > 0) t.cv = Math.max(t.cv, o.p / CONV.time);
  if (o.p < CONV.time) return;
  u.rest = G.time + CONV.rest;
  setOrder(u, { t: 'idle' });
  defect(t, u.team);
}
/** L'unité change de camp. */
function defect(t, team) {
  tell(t.team, `${DEF[t.kind].name} converti par l’ennemi !`, 'bad');
  tell(team, `${DEF[t.kind].name} ennemi converti.`, 'good');
  G.stats[t.team].taken++;
  G.stats[team].conv++;
  mark(team, 'c', t.kind);
  clearQ(t);
  setOrder(t, { t: 'idle' });
  t.team = team;
  t.cv = 0;
  t.rest = 0;
  refit(t);
  bus.fx('defect', t.x, t.y, t);
  for (const e of G.ents) if (!e.dead && !e.isB && e.team === team) e.oq = e.oq.filter((o) => o.tgt !== t);
}
// ---- Séparation des unités ----
// Deux unités en marche ne se repoussent jamais de face : chacune glisse sur le côté sans perdre son avance.
// (L'ancienne poussée tournante les faisait s'enrouler l'une autour de l'autre.)
const slide = (u, nx, ny) => {
  // n : direction du voisin. Composantes le long du cap et en travers.
  const cx = Math.cos(u.dir),
    cy = Math.sin(u.dir),
    a = nx * cx + ny * cy,
    s = nx * -cy + ny * cx;
  if (a < 0.2) return [-nx, -ny];
  // Presque de face : tout le monde serre à droite, le croisement est donc toujours cohérent.
  const k = Math.abs(s) < 0.45 ? -1 : -Math.sign(s);
  return [-cy * k, cx * k];
};
export function separate() {
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.dead || u.inside) continue;
    const uw = u.order.t === 'gather' || u.order.t === 'build';
    near(u.x, u.y, 24, (v) => {
      if (v.id <= u.id || v.dead || v.inside || isAir(u) !== isAir(v)) return;
      const ally = u.team === v.team;
      if (uw && ally && (v.order.t === 'gather' || v.order.t === 'build')) return;
      let dx = v.x - u.x,
        dy = v.y - u.y;
      const both = u.moving && v.moving,
        // Entre alliés en marche, on tolère que les corps se frôlent : la troupe reste fluide.
        md = (u.r + v.r) * (both ? (ally ? 0.55 : 0.7) : 0.8);
      let d2 = dx * dx + dy * dy;
      if (d2 >= md * md) return;
      if (d2 < 0.01) {
        const a = ((u.id * 2.4 + v.id) % 6.28);
        dx = Math.cos(a) * 0.1;
        dy = Math.sin(a) * 0.1;
        d2 = 0.01;
      }
      const d = Math.sqrt(d2),
        nx = dx / d,
        ny = dy / d,
        push = Math.min((md - d) * 0.6, 1.6);
      if (!u.moving && !v.moving) {
        const h = push * 0.5;
        u.x -= nx * h; u.y -= ny * h; v.x += nx * h; v.y += ny * h;
        return;
      }
      const go = (e, x, y, k) => {
        const [a, b] = slide(e, x, y);
        e.x += a * k;
        e.y += b * k;
      };
      if (both) {
        go(u, nx, ny, push * 0.5);
        go(v, -nx, -ny, push * 0.5);
        return;
      }
      // Un seul marche : il contourne. L'allié au repos s'écarte un peu, pas celui qui se bat ou travaille.
      const m = u.moving ? u : v,
        s = u.moving ? v : u,
        k = u.moving ? 1 : -1,
        firm = !ally || s.working || s.order.t === 'hold' || G.time - s.atkAt < 1.5;
      go(m, nx * k, ny * k, push * (firm ? 0.8 : 0.45));
      if (!firm) {
        s.x += nx * k * push * 0.4;
        s.y += ny * k * push * 0.4;
      }
    });
  }
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.dead || u.inside) continue;
    if (!isAir(u) && !passable(tileOf(u.x), tileOf(u.y))) {
      if (passable(tileOf(u.px), tileOf(u.py))) {
        u.x = u.px;
        u.y = u.py;
      } else {
        const f = nearestFree(tileOf(u.x), tileOf(u.y));
        if (f) {
          u.x = (f[0] + 0.5) * TS;
          u.y = (f[1] + 0.5) * TS;
        }
      }
    }
    u.x = clamp(u.x, TS, (MW - 1) * TS);
    u.y = clamp(u.y, TS, (MH - 1) * TS);
  }
}
// ---- Visibilité ----
export function updVis() {
  // Contre l'IA, seul le camp du joueur compte. Chez l'invité, seul le sien est connu.
  for (const t of G.remote || G.ai ? [ME] : [0, 1]) {
    const vis = VIS[t],
      expl = EXPL[t];
    vis.fill(0);
    for (const e of G.ents) {
      if (e.dead || e.team !== t) continue;
      const s = DEF[e.kind].sight + (e.isB ? e.w / 2 : 0),
        cx = e.x / TS,
        cy = e.y / TS,
        y1 = Math.min(MH - 1, Math.ceil(cy + s)),
        x1 = Math.min(MW - 1, Math.ceil(cx + s));
      for (let y = Math.max(0, Math.floor(cy - s)); y <= y1; y++)
        for (let x = Math.max(0, Math.floor(cx - s)); x <= x1; x++)
          if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= s * s) vis[y * MW + x] = expl[y * MW + x] = 1;
    }
    if (G.reveal) {
      vis.fill(1);
      expl.fill(1);
    }
    for (const e of G.ents) if (e.isB && e.team !== t && !seenBy(e, t) && seeEnt(e, t)) {
        e.seen |= 1 << t;
        if (t === ME && e.team !== 2) bus.built(e);
      }
  }
  G.visV++;
}
