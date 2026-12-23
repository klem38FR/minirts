// Ordres du joueur. Les fonctions reçoivent des positions monde ; le choix à l'écran est fait par l'interface.
import { TS, MW, TREE, DEF, UPG } from '../config.js';
import { G, bus, terrain, expl, tIdx, tileOf } from './state.js';
import { passable, nearestFree } from './path.js';
import { lvl, costOf, supply, reqMet, afford, pay, refund, lackMsg, findTree, setOrder, issue, canPlace, freeB } from './core.js';
export function ownUnits() {
  return G.sel.filter((e) => !e.dead && e.team === 0 && !e.isB);
}
export function ownBlds() {
  return G.sel.filter((e) => !e.dead && e.team === 0 && e.isB);
}
export function formation(wx, wy, n) {
  let s = nearestFree(tileOf(wx), tileOf(wy), 10);
  if (!s) return [];
  if (n === 1 && passable(tileOf(wx), tileOf(wy))) return [[wx, wy]];
  const out = [],
    seen = new Set([tIdx(s[0], s[1])]),
    q = [s];
  while (q.length && out.length < n) {
    const [x, y] = q.shift();
    out.push([(x + 0.5) * TS, (y + 0.5) * TS]);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx,
        ny = y + dy,
        i = tIdx(nx, ny);
      if (!seen.has(i) && passable(nx, ny)) {
        seen.add(i);
        q.push([nx, ny]);
      }
    }
  }
  return out;
}
export function ordPt(o) {
  if (!o) return null;
  if (o.t === 'move' || o.t === 'amove') return [o.x, o.y, o.t === 'amove' ? '#e45f4c' : '#78d08a'];
  if (o.t === 'build') {
    const d = DEF[o.kind || o.b.kind],
      tx = o.b ? o.b.tx : o.tx,
      ty = o.b ? o.b.ty : o.ty;
    return [(tx + d.w / 2) * TS, (ty + d.h / 2) * TS, '#d3a748'];
  }
  if (o.t === 'gather') {
    if (o.mine) return [o.mine.x, o.mine.y, '#efc94c'];
    if (o.tree != null) return [((o.tree % MW) + 0.5) * TS, (((o.tree / MW) | 0) + 0.5) * TS, '#b07a45'];
    if (o.drop) return [o.drop.x, o.drop.y, '#d3a748'];
  }
  if (o.t === 'attack' && o.tgt && !o.tgt.dead) return [o.tgt.x, o.tgt.y, '#e45f4c'];
  return null;
}
export function lastPos(u, sh) {
  if (sh && u.oq.length) {
    const p = ordPt(u.oq[u.oq.length - 1]);
    if (p) return p;
  }
  return [u.x, u.y];
}
export function cmdMove(units, wx, wy, amove, sh) {
  const spots = formation(wx, wy, units.length);
  const left = [...units];
  for (const s of spots) {
    if (!left.length) break;
    let bi = 0,
      bd = 1e9;
    left.forEach((u, i) => {
      const p = lastPos(u, sh);
      const d = Math.hypot(p[0] - s[0], p[1] - s[1]);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    const u = left.splice(bi, 1)[0];
    issue(u, amove ? { t: 'amove', x: s[0], y: s[1] } : { t: 'move', x: s[0], y: s[1] }, sh);
  }
  for (const u of left) issue(u, amove ? { t: 'amove', x: wx, y: wy } : { t: 'move', x: wx, y: wy }, sh);
}
export function treeAt(wx, wy) {
  const x = tileOf(wx),
    y = tileOf(wy),
    i = tIdx(x, y);
  return terrain[i] === TREE && expl[i] ? i : null;
}
export function cmdGather(ws, mine, tree, sh) {
  const ex = new Set();
  for (const u of ws) {
    if (mine) issue(u, { t: 'gather', mine, ph: u.carry && u.carry.t === 'g' ? 'ret' : 'go' }, sh);
    else {
      let t = tree;
      if (
        ex.has(t) ||
        !(
          passable((t % MW) + 1, (t / MW) | 0) ||
          passable((t % MW) - 1, (t / MW) | 0) ||
          passable(t % MW, ((t / MW) | 0) + 1) ||
          passable(t % MW, ((t / MW) | 0) - 1)
        )
      ) {
        const n = findTree(t % MW, (t / MW) | 0, 6, ex);
        if (n != null) t = n;
      }
      ex.add(t);
      issue(u, { t: 'gather', tree: t, ph: u.carry && u.carry.t === 'w' ? 'ret' : 'go' }, sh);
    }
  }
}
export function smart(units, wx, wy, sh, e) {
  sh = !!(sh || G.shiftLock);
  const ws = units.filter((u) => u.kind === 'worker'),
    fs = units.filter((u) => u.kind !== 'worker');
  if (e && e.team === 1) {
    units.forEach((u) => issue(u, { t: 'attack', tgt: e }, sh));
    mark(wx, wy, '#e45f4c');
    bus.sfx('cmd');
    return;
  }
  if (e && e.kind === 'mine' && ws.length) {
    cmdGather(ws, e, null, sh);
    if (fs.length) cmdMove(fs, wx, wy, false, sh);
    mark(wx, wy, '#efc94c');
    bus.sfx('cmd');
    return;
  }
  const tr = treeAt(wx, wy);
  if (tr != null && ws.length) {
    cmdGather(ws, null, tr, sh);
    if (fs.length) cmdMove(fs, wx, wy, false, sh);
    mark(wx, wy, '#b07a45');
    bus.sfx('cmd');
    return;
  }
  if (e && e.team === 0 && e.isB && !e.done && ws.length) {
    ws.forEach((u) => issue(u, { t: 'build', b: e, kind: e.kind }, sh));
    if (fs.length) cmdMove(fs, wx, wy, false, sh);
    mark(wx, wy, '#d3a748');
    bus.sfx('cmd');
    return;
  }
  if (e && e.team === 0 && e.isB && e.done && DEF[e.kind].drop && ws.some((u) => u.carry)) {
    ws.filter((u) => u.carry).forEach((u) => issue(u, { t: 'gather', ph: 'ret', drop: e }, sh));
    mark(wx, wy, '#d3a748');
    bus.sfx('cmd');
    return;
  }
  cmdMove(units, wx, wy, false, sh);
  mark(wx, wy, '#78d08a');
  bus.sfx('cmd');
}
export function setRally(wx, wy, e) {
  const tr = treeAt(wx, wy);
  for (const b of ownBlds())
    if (b.done && DEF[b.kind].train) b.rally = { x: wx, y: wy, mine: e && e.kind === 'mine' ? e : null, tree: tr };
  mark(wx, wy, '#d3a748');
  bus.sfx('cmd');
}
export function mark(x, y, c) {
  G.marks.push({ x, y, c, t: 0.6 });
}
export function doTarget(wx, wy, sh, e) {
  sh = !!(sh || G.shiftLock);
  const m = G.mode;
  G.mode = null;
  const us = ownUnits();
  if (m.cmd === 'amove') {
    if (e && e.team === 1) {
      us.forEach((u) => issue(u, { t: 'attack', tgt: e }, sh));
    } else cmdMove(us, wx, wy, true, sh);
    mark(wx, wy, '#e45f4c');
    bus.sfx('cmd');
  } else if (m.cmd === 'move') {
    cmdMove(us, wx, wy, false, sh);
    mark(wx, wy, '#78d08a');
    bus.sfx('cmd');
  } else if (m.cmd === 'gather') {
    const tr = treeAt(wx, wy),
      ws = us.filter((u) => u.kind === 'worker');
    if (e && e.kind === 'mine') cmdGather(ws, e, null, sh);
    else if (tr != null) cmdGather(ws, null, tr, sh);
    else {
      bus.msg('Choisissez une mine d’or ou un arbre.', 'bad');
      bus.sfx('err');
    }
  } else if (m.cmd === 'rally') setRally(wx, wy, e);
  bus.ui(true);
}
export function startTarget(cmd) {
  G.mode = { t: 'target', cmd };
  bus.ui(true);
}
export function cancelMode() {
  G.mode = null;
  bus.ui(true);
}
export function startPlace(k, wx, wy) {
  if (!reqMet(0, k)) {
    bus.msg(`Nécessite : ${DEF[DEF[k].req].name}.`, 'bad');
    bus.sfx('err');
    return;
  }
  if (!afford(0, DEF[k].cost)) {
    bus.msg(lackMsg(DEF[k].cost), 'bad');
    bus.sfx('err');
    return;
  }
  G.mode = { t: 'place', kind: k, tx: 0, ty: 0, ok: false };
  moveGhost(wx, wy);
  const m = G.mode;
  if (!m.ok) {
    outer: for (let r = 1; r <= 10; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (placeOk(k, m.tx + dx, m.ty + dy)) {
            m.tx += dx;
            m.ty += dy;
            m.ok = true;
            break outer;
          }
        }
  }
  bus.ui(true);
}
export function pendingBuilds() {
  const out = [];
  for (const e of G.ents) {
    if (e.dead || e.team !== 0 || e.isB) continue;
    for (const o of [e.order, ...e.oq]) if (o.t === 'build' && !o.b && o.kind) out.push(o);
  }
  return out;
}
export function placeOk(k, tx, ty) {
  if (!canPlace(k, tx, ty, 0, true)) return false;
  const d = DEF[k];
  for (const o of pendingBuilds()) {
    const e = DEF[o.kind];
    if (tx < o.tx + e.w && tx + d.w > o.tx && ty < o.ty + e.h && ty + d.h > o.ty) return false;
  }
  return true;
}
export function moveGhost(wx, wy) {
  const m = G.mode;
  if (!m || m.t !== 'place') return;
  const d = DEF[m.kind];
  m.tx = Math.round(wx / TS - d.w / 2);
  m.ty = Math.round(wy / TS - d.h / 2);
  m.ok = placeOk(m.kind, m.tx, m.ty);
}
export function confirmPlace(keep) {
  keep = !!(keep || G.shiftLock);
  const m = G.mode;
  if (!m || m.t !== 'place') return;
  const d = DEF[m.kind];
  m.ok = placeOk(m.kind, m.tx, m.ty);
  if (!m.ok) {
    bus.msg('Emplacement impossible ici.', 'bad');
    bus.sfx('err');
    return;
  }
  if (!afford(0, d.cost)) {
    bus.msg(lackMsg(d.cost), 'bad');
    bus.sfx('err');
    G.mode = null;
    bus.ui(true);
    return;
  }
  const ws = ownUnits().filter((u) => u.kind === 'worker');
  if (!ws.length) {
    G.mode = null;
    return;
  }
  const cx = (m.tx + d.w / 2) * TS,
    cy = (m.ty + d.h / 2) * TS;
  let w = keep && G.lastBuilder && !G.lastBuilder.dead && ws.includes(G.lastBuilder) ? G.lastBuilder : null;
  if (!w) {
    ws.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
    w = ws[0];
  }
  G.lastBuilder = w;
  pay(0, d.cost);
  issue(w, { t: 'build', kind: m.kind, tx: m.tx, ty: m.ty, paid: true }, keep);
  mark(cx, cy, '#d3a748');
  bus.sfx('cmd');
  if (keep) {
    m.ok = placeOk(m.kind, m.tx, m.ty);
    if (!G.shiftLock) G.placedQ = true;
  }
  if (!keep) {
    G.mode = null;
    G.menu = 'main';
  }
  bus.ui(true);
}
export function queueAt(blds, k) {
  const c = costOf(0, k);
  if (UPG[k] && (researching(0, k) || lvl(0, k) >= UPG[k].max)) return;
  if (!reqMet(0, k)) {
    bus.msg(`Nécessite : ${DEF[(DEF[k] || UPG[k]).req].name}.`, 'bad');
    bus.sfx('err');
    return;
  }
  const b = blds.filter((b) => b.done).sort((a, b) => a.queue.length - b.queue.length)[0];
  if (!b) return;
  if (b.queue.length >= 5) {
    bus.msg('File d’attente pleine (5 maximum).', 'bad');
    bus.sfx('err');
    return;
  }
  if (!afford(0, c)) {
    bus.msg(lackMsg(c), 'bad');
    bus.sfx('err');
    return;
  }
  if (DEF[k]) {
    const s = supply(0);
    if (s.used + DEF[k].sup > s.cap) {
      bus.msg(s.cap >= 100 ? 'Ravitaillement maximum atteint.' : 'Ravitaillement insuffisant : construisez une ferme.', 'bad');
      bus.sfx('err');
      return;
    }
  }
  pay(0, c);
  b.queue.push(k);
  bus.sfx('cmd');
  bus.ui(true);
}
export function unqueue(b) {
  if (!b.queue.length) return;
  const k = b.queue.pop();
  refund(0, costOf(0, k));
  if (!b.queue.length) b.qp = 0;
  bus.ui(true);
}
export function cancelBuilding(b) {
  if (b.done) return;
  refund(0, DEF[b.kind].cost, 0.75);
  for (const e of G.ents) if (!e.dead && !e.isB && e.order.t === 'build' && e.order.b === b) setOrder(e, { t: 'idle' });
  b.dead = true;
  freeB(b);
  bus.msg('Construction annulée (75 % remboursés).');
  bus.ui(true);
}
export function researching(team, k) {
  return G.ents.some((e) => !e.dead && e.team === team && e.isB && e.queue.includes(k));
}
