// Règles du jeu : ordres, combat, construction, séparation, visibilité.
import { TS, MW, MH, NT, GRASS, TREE, DEF, UPG, BARM, B_ARM, BASE_SUPPLY } from '../config.js';
import { G, bus, terrain, wood, bmap, stump, VIS, EXPL, ME, clamp, tIdx, tileOf } from './state.js';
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
  return [Math.round(c[0] * 1.1 ** l), Math.round(c[1] * 1.1 ** l)];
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
export function newEnt(o) {
  o.id = G.nid++;
  G.ents.push(o);
  G.byId.set(o.id, o);
  return o;
}
export function mkUnit(kind, team, x, y) {
  const d = DEF[kind];
  return newEnt({
    kind,
    team,
    isB: false,
    x,
    y,
    px: x,
    py: y,
    r: d.r,
    hp: d.hp,
    maxhp: d.hp,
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
    oq: [],
  });
}
export function mkBuilding(kind, team, tx, ty, done) {
  const d = DEF[kind];
  const b = newEnt({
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
    hp: done ? d.hp : Math.max(1, (d.hp * 0.1) | 0),
    maxhp: d.hp,
    done,
    prog: done ? 1 : 0,
    queue: [],
    qp: 0,
    rally: null,
    cd: 0,
    flash: 0,
    seen: 0,
    gold: 0,
  });
  for (let y = ty; y < ty + d.h; y++) for (let x = tx; x < tx + d.w; x++) bmap[tIdx(x, y)] = b.id;
  return b;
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
const cue = (n, e) => bus.snd(n, e.x, e.y, e.team);
export function atkOf(u, t) {
  const d = DEF[u.kind];
  return (d.atk || 0) + (!u.isB ? lvl(u.team, 'upAtk') : 0) + (t && d.bonus && d.bonus === t.kind ? 1 : 0);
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
export function reqMet(team, k) {
  const r = (DEF[k] || UPG[k]).req;
  return !r || hasBuilt(team, r);
}
export function afford(team, c) {
  return G.res[team][0] >= c[0] && G.res[team][1] >= c[1];
}
export function pay(team, c) {
  G.res[team][0] -= c[0];
  G.res[team][1] -= c[1];
}
export function refund(team, c, f = 1) {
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
  if (p.t === 'build' && !p.b && p.paid) refund(u.team, DEF[p.kind].cost);
  if (u.inside) exitMine(u, p.mine);
  u.order = o;
  u.path = null;
  u.pi = 0;
  u.fail = 0;
  u.pmode = null;
  u.working = false;
}
export function clearQ(u) {
  for (const o of u.oq) if (o.t === 'build' && !o.b && o.paid) refund(u.team, DEF[o.kind].cost);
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
    if (dd > rad || !canSee(u.team, e)) return;
    const sc = dd + (e.kind === 'worker' ? TS : 0);
    if (sc < bs) {
      bs = sc;
      best = e;
    }
  });
  for (const e of blds) {
    if (e.dead || e.team === u.team || e.team === 2) continue;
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
      cue(t.isB ? 'hitB' : u.kind === 'knight' ? 'hitK' : u.kind === 'worker' ? 'hitW' : 'hit', t);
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
  const o = u.order;
  switch (o.t) {
    case 'idle':
      u.fail = 0;
      if (u.oq.length) {
        setOrder(u, u.oq.shift());
        break;
      }
      if (u.kind !== 'worker' && (u.scan -= dt) <= 0) {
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
      if (!o.tgt && !o.giveup && (u.scan -= dt) <= 0) {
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
  }
}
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
      cue(u.carry.t === 'g' ? 'dropG' : 'dropW', u);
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
  let b = o.b;
  if (b && (b.dead || b.done)) {
    setOrder(u, { t: 'idle' });
    return;
  }
  const dd = DEF[o.kind || b.kind];
  const tx = b ? b.tx : o.tx,
    ty = b ? b.ty : o.ty;
  const dist = rectDist(u, tx, ty, dd.w, dd.h);
  if (dist > 22) {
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
  if (!b) {
    if (!canPlace(o.kind, tx, ty, u.team, false, u)) {
      tell(u.team, 'Emplacement bloqué : construction annulée.', 'bad');
      setOrder(u, { t: 'idle' });
      return;
    }
    o.paid = false;
    b = mkBuilding(o.kind, u.team, tx, ty, false);
    o.b = b;
    if (seeEnt(b)) bus.built(b);
    pushOut(b);
  }
  u.working = true;
  u.dir = Math.atan2(b.y - u.y, b.x - u.x);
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
export function onBuilt(b) {
  tell(b.team, `${DEF[b.kind].name} : construction terminée.`, 'good');
  cue('built', b);
}
export function pushOut(b) {
  for (const e of G.ents) {
    if (e.dead || e.isB || e.inside) continue;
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
export function canPlace(kind, tx, ty, team, checkExpl, builder) {
  const d = DEF[kind];
  if (tx < 1 || ty < 1 || tx + d.w > MW - 1 || ty + d.h > MH - 1) return false;
  for (let y = ty; y < ty + d.h; y++)
    for (let x = tx; x < tx + d.w; x++) {
      const i = tIdx(x, y);
      if (terrain[i] !== GRASS || bmap[i]) return false;
      if (checkExpl && !EXPL[team][i]) return false;
    }
  for (const e of G.ents) {
    if (e.dead || e.isB || e.team === team || e.inside) continue;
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
        tell(b.team, `${UPG[k].name} niveau ${G.upg[b.team][k]} : recherche terminée.`, 'good');
        cue('study', b);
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
  G.stats[b.team].made++;
  cue('ready.' + k, b);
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
    ty = t.y - (t.isB ? 0 : 4);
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
    dmg: src.isB ? d.atk : atkOf(src, d.proj === 'arrow' ? t : null),
    team: src.team,
    att: src,
    splash: d.splash || 0,
    bonusB: d.bonusB || 1,
  });
  cue(d.proj === 'stone' ? 'throw' : 'arrow', src);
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
        if (p.tgt && !p.tgt.dead) hurt(p.tgt, p.dmg, p.att);
      } else {
        for (const e of G.ents) {
          if (e.dead || e.team === p.team || e.team === 2 || e.inside) continue;
          const dd = e.isB ? edgeDist({ x: p.tx, y: p.ty, r: 0, isB: false }, e) : Math.hypot(e.x - p.tx, e.y - p.ty) - e.r;
          if (dd <= p.splash * TS) hurt(e, p.dmg * (e.isB ? p.bonusB : 1) * (dd > TS * 0.5 ? 0.6 : 1), p.att);
        }
        bus.fx('impact', p.tx, p.ty);
        bus.snd('boom', p.tx, p.ty, 2);
      }
    }
  }
  G.proj = G.proj.filter((p) => !p.done);
}
export function hurt(t, amount, att) {
  if (t.dead || t.kind === 'mine') return;
  const dmg = (amount * (0.85 + Math.random() * 0.15) * 100) / (100 + armOf(t));
  t.hp -= dmg;
  t.flash = 0.12;
  alertAt(t);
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
      e.kind !== 'worker' &&
      e.order.t === 'idle' &&
      Math.hypot(e.x - t.x, e.y - t.y) < 7 * TS
    )
      list.push(e);
  });
  for (const e of list) {
    if (e.kind === 'worker' || e.dead) continue;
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
    if (e.kind !== 'mine') {
      decal({ k: 'rubble', x: e.x, y: e.y, w: e.w, t: 30, id: e.id, team: e.team });
      bus.fx('collapse', e.x, e.y, e);
      bus.snd('collapse', e.x, e.y, e.team);
    } else for (const t of [0, 1]) if (EXPL[t][tIdx(e.tx, e.ty)]) tell(t, 'Une mine d’or est épuisée.');
  } else {
    clearQ(e);
    const bo = e.order;
    if (bo.t === 'build' && !bo.b && bo.paid) refund(e.team, DEF[bo.kind].cost);
    decal({ k: 'corpse', kind: e.kind, x: e.x, y: e.y, dir: e.dir, t: 12, at: G.time, team: e.team, id: e.id });
    cue(e.kind === 'knight' ? 'dieK' : e.kind === 'catapult' ? 'collapse' : 'die', e);
  }
  if (e.team === 2) return;
  if (!e.isB) {
    G.stats[e.team].lost++;
    if (att && att.team === 1 - e.team) G.stats[1 - e.team].kills++;
  } else G.stats[1 - e.team].razed++;
}
function decal(d) {
  G.decals.push(d);
  bus.decal(d);
}
export function alertAt(t) {
  if (t.team === 2) return;
  const dt = G.time - G.alertT[t.team];
  if (dt > 12) {
    G.alertT[t.team] = G.time;
    tell(t.team, 'Vous êtes attaqué !', 'bad');
    bus.alert(t.team, t.x, t.y, true);
  } else if (dt > 3) bus.alert(t.team, t.x, t.y, false);
}
// ---- Séparation des unités ----
export function separate() {
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.dead || u.inside) continue;
    const uw = u.order.t === 'gather' || u.order.t === 'build';
    near(u.x, u.y, 24, (v) => {
      if (v.id <= u.id || v.dead || v.inside) return;
      if (uw && u.team === v.team && (v.order.t === 'gather' || v.order.t === 'build')) return;
      let dx = v.x - u.x,
        dy = v.y - u.y;
      const md = (u.r + v.r) * 0.8;
      let d2 = dx * dx + dy * dy;
      if (d2 >= md * md) return;
      if (d2 < 0.01) {
        dx = Math.random() - 0.5;
        dy = Math.random() - 0.5;
        d2 = dx * dx + dy * dy || 1;
      }
      const d = Math.sqrt(d2),
        push = md - d,
        wu = u.moving && !v.moving ? 0.2 : !u.moving && v.moving ? 0.8 : 0.5;
      let nx = dx / d,
        ny = dy / d;
      if (u.moving && v.moving) {
        const ox = nx,
          oy = ny;
        nx = ox - oy * 0.8;
        ny = oy + ox * 0.8;
        const l = Math.hypot(nx, ny);
        nx /= l;
        ny /= l;
      }
      u.x -= nx * push * wu;
      u.y -= ny * push * wu;
      v.x += nx * push * (1 - wu);
      v.y += ny * push * (1 - wu);
    });
  }
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.dead || u.inside) continue;
    if (!passable(tileOf(u.x), tileOf(u.y))) {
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
