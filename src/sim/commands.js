// Ordres des joueurs. L'interface fabrique des commandes en données simples ; exec() les vérifie et les applique.
// En partie à deux, l'invité envoie ses commandes à l'hôte : exec() ne fait confiance à aucun champ reçu.
import { TS, MW, MH, TREE, DEF, UPG, BUILDABLE, MILITIA_MAX } from '../config.js';
import { G, bus, terrain, EXPL, ME, tIdx, tileOf } from './state.js';
import { passable, nearestFree } from './path.js';
import { lvl, costOf, supply, reqMet, afford, pay, refund, lackMsg, findTree, setOrder, clearQ, issue, canPlace, freeB, seeEnt, seenBy, mkPlan, dropPlan, freeBuilders, convRefusal, civil, missing, isAir, canHit, militiaOf } from './core.js';

const MAXQ = 40; // ordres enchaînés par unité
export const ownUnits = () => G.sel.filter((e) => !e.dead && e.team === ME && !e.isB);
export const ownBlds = () => G.sel.filter((e) => !e.dead && e.team === ME && e.isB);

export function formation(wx, wy, n) {
  const s = nearestFree(tileOf(wx), tileOf(wy), 10);
  if (!s) return [];
  if (n === 1 && passable(tileOf(wx), tileOf(wy))) return [[wx, wy]];
  const out = [], seen = new Set([tIdx(s[0], s[1])]), q = [s];
  while (q.length && out.length < n) {
    const [x, y] = q.shift();
    out.push([(x + 0.5) * TS, (y + 0.5) * TS]);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, i = tIdx(nx, ny);
      if (!seen.has(i) && passable(nx, ny)) { seen.add(i); q.push([nx, ny]); }
    }
  }
  return out;
}
/** Point visé par un ordre et sa couleur, pour le tracé des files d'ordres. */
export function ordPt(o) {
  if (!o) return null;
  if (o.t === 'move' || o.t === 'amove') return [o.x, o.y, o.t === 'amove' ? '#e45f4c' : '#78d08a'];
  if (o.t === 'ground') return [o.x, o.y, '#ff8a3c'];
  if (o.t === 'build') {
    const b = o.b, d = DEF[b.kind];
    return [(b.tx + d.w / 2) * TS, (b.ty + d.h / 2) * TS, '#d3a748'];
  }
  if (o.t === 'gather') {
    if (o.mine) return [o.mine.x, o.mine.y, '#efc94c'];
    if (o.tree != null) return [((o.tree % MW) + 0.5) * TS, (((o.tree / MW) | 0) + 0.5) * TS, '#b07a45'];
    if (o.drop) return [o.drop.x, o.drop.y, '#d3a748'];
  }
  if (o.t === 'attack' && o.tgt && !o.tgt.dead) return [o.tgt.x, o.tgt.y, '#e45f4c'];
  if ((o.t === 'heal' || o.t === 'convert') && o.tgt && !o.tgt.dead) return [o.tgt.x, o.tgt.y, o.t === 'heal' ? '#ffe7a0' : '#c79bff'];
  return null;
}
const give = (u, o, sh) => { if (!sh || u.oq.length < MAXQ) issue(u, o, sh); };
function lastPos(u, sh) {
  const p = sh && u.oq.length ? ordPt(u.oq[u.oq.length - 1]) : null;
  return p || [u.x, u.y];
}
function cmdMove(all, wx, wy, amove, sh) {
  // Les dirigeables visent le point exact, en grille lâche, quel que soit le terrain.
  const air = all.filter(isAir), units = all.filter((u) => !isAir(u));
  air.forEach((u, i) => give(u, { t: 'move', x: Math.min(MW * TS - TS, wx + (i % 3) * 44), y: Math.min(MH * TS - TS, wy + ((i / 3) | 0) * 44) }, sh));
  const t = amove ? 'amove' : 'move', left = [...units];
  for (const s of formation(wx, wy, units.length)) {
    if (!left.length) break;
    let bi = 0, bd = 1e9;
    left.forEach((u, i) => { const p = lastPos(u, sh), d = Math.hypot(p[0] - s[0], p[1] - s[1]); if (d < bd) { bd = d; bi = i; } });
    give(left.splice(bi, 1)[0], { t, x: s[0], y: s[1] }, sh);
  }
  for (const u of left) give(u, { t, x: wx, y: wy }, sh);
}
export function treeAt(wx, wy, team = ME) {
  const i = tIdx(tileOf(wx), tileOf(wy));
  return terrain[i] === TREE && EXPL[team][i] ? i : null;
}
function cmdGather(ws, mine, tree, sh) {
  const ex = new Set(), open = (t) => { const x = t % MW, y = (t / MW) | 0; return passable(x + 1, y) || passable(x - 1, y) || passable(x, y + 1) || passable(x, y - 1); };
  for (const u of ws) {
    if (mine) { give(u, { t: 'gather', mine, ph: u.carry && u.carry.t === 'g' ? 'ret' : 'go' }, sh); continue; }
    let t = tree;
    if (ex.has(t) || !open(t)) { const n = findTree(t % MW, (t / MW) | 0, 6, ex); if (n != null) t = n; }
    ex.add(t);
    give(u, { t: 'gather', tree: t, ph: u.carry && u.carry.t === 'w' ? 'ret' : 'go' }, sh);
  }
}

/** Envoie des paysans réparer un bâtiment allié abîmé. */
function mendAll(ws, e, sh, team = e?.team) {
  if (!e || !e.isB || !e.done || e.team !== team || e.hp >= e.maxhp || !ws.length) return false;
  ws.forEach((u) => give(u, { t: 'build', b: e, rep: true }, sh));
  return true;
}
/** Attaque une cible. Les moines convertissent s'ils le peuvent, sinon ils suivent la troupe en soignant. */
function strikeAt(us, e, sh) {
  for (const u of us) {
    if (isAir(u)) give(u, { t: 'move', x: e.x, y: e.y }, sh);
    else if (u.kind !== 'monk' && canHit(u, e)) give(u, { t: 'attack', tgt: e }, sh);
    else if (u.kind === 'monk' && !e.isB && !isAir(e) && !convRefusal(u)) give(u, { t: 'convert', tgt: e, p: 0 }, sh);
    else if (us.length > 1) give(u, { t: 'amove', x: e.x, y: e.y }, sh);
  }
}
/** Chaque nouveau bâtiment va au paysan qui en a le moins à construire, puis au plus proche. */
export function pickBuilder(ws, x, y, sh) {
  const load = (u) => (u.order.t === 'build') + u.oq.filter((o) => o.t === 'build').length,
    far = (u) => { const p = lastPos(u, sh); return Math.hypot(p[0] - x, p[1] - y); };
  return ws.map((u) => [u, sh ? load(u) : 0, far(u)]).sort((a, b) => a[1] - b[1] || a[2] - b[2])[0]?.[0];
}

// ---- exécution, chez celui qui fait foi ----
const num = (v, max) => (Number.isFinite(v) ? Math.max(1, Math.min(max - 1, v)) : null);
const tell = (team, t) => { bus.msg(t, 'bad', team); return false; };
/** Applique une commande au nom d'un camp. Renvoie false si elle est refusée. */
export function exec(team, c) {
  if (!c || typeof c !== 'object' || G.state !== 'play' || G.paused) return false;
  const mine = (ids, isB) => (Array.isArray(ids) ? [...new Set(ids.slice(0, 220))] : []).map((i) => G.byId.get(i)).filter((e) => e && !e.dead && e.team === team && e.isB === isB);
  const us = mine(c.u, false), bs = mine(c.b, true), sh = c.q === true, x = num(c.x, MW * TS), y = num(c.y, MH * TS);
  let e = G.byId.get(c.e) || null;
  // Une cible invisible pour ce camp est traitée comme absente.
  if (e && (e.dead || (e.team === 1 - team && !(e.isB ? seenBy(e, team) : seeEnt(e, team))))) e = null;
  const foe = e && e.team === 1 - team, workers = us.filter((u) => u.kind === 'worker');
  switch (c.k) {
    case 'smart': {
      if (!us.length || x == null || y == null) return false;
      const rest = () => { const f = us.filter((u) => u.kind !== 'worker'); if (f.length) cmdMove(f, x, y, false, sh); };
      if (foe) {
        if (us.length === 1 && us[0].kind === 'monk') { const why = e.isB ? 'Un bâtiment ne se convertit pas.' : isAir(e) ? 'Un dirigeable est trop haut pour être converti.' : convRefusal(us[0]); if (why) return tell(team, why); }
        if (isAir(e) && !us.some((u) => isAir(u) || canHit(u, e))) return tell(team, 'Trop haut : seuls les archers, les tours et les catapultes atteignent un dirigeable.');
        strikeAt(us, e, sh);
        return true;
      }
      const monks = us.filter((u) => u.kind === 'monk');
      if (monks.length === us.length && e && e.team === team && !e.isB && e.hp < e.maxhp && !monks.includes(e)) { monks.forEach((u) => give(u, { t: 'heal', tgt: e }, sh)); return true; }
      const tr = treeAt(x, y, team);
      if (workers.length) {
        if (e && e.kind === 'mine') { cmdGather(workers, e, null, sh); rest(); return true; }
        if (tr != null) { cmdGather(workers, null, tr, sh); rest(); return true; }
        if (e && e.team === team && e.isB && !e.done) { workers.forEach((u) => give(u, { t: 'build', b: e }, sh)); rest(); return true; }
        const full = workers.filter((u) => u.carry);
        if (e && e.team === team && e.isB && e.done && DEF[e.kind].drop && full.length) { full.forEach((u) => give(u, { t: 'gather', ph: 'ret', drop: e }, sh)); mendAll(workers.filter((u) => !u.carry), e, sh); return true; }
        if (mendAll(workers, e, sh, team)) { rest(); return true; }
      }
      cmdMove(us, x, y, false, sh);
      return true;
    }
    case 'move': case 'amove':
      if (!us.length || x == null || y == null) return false;
      if (c.k === 'amove' && foe) strikeAt(us, e, sh); else cmdMove(us, x, y, c.k === 'amove', sh);
      return true;
    case 'gather': {
      if (!workers.length || x == null || y == null) return false;
      const tr = treeAt(x, y, team);
      if (e && e.kind === 'mine') cmdGather(workers, e, null, sh); else if (tr != null) cmdGather(workers, null, tr, sh); else return false;
      return true;
    }
    case 'repair':
      if (!workers.length || !e || !e.isB || e.team !== team) return tell(team, 'Choisissez un de vos bâtiments.');
      if (!e.done) { workers.forEach((u) => give(u, { t: 'build', b: e }, sh)); return true; }
      return mendAll(workers, e, sh) || tell(team, 'Ce bâtiment est intact.');
    case 'ground': {
      const cs = us.filter((u) => u.kind === 'catapult');
      if (!cs.length || x == null || y == null) return false;
      cs.forEach((u) => give(u, { t: 'ground', x, y }, sh));
      return true;
    }
    case 'heal': case 'convert': {
      const ms = us.filter((u) => u.kind === 'monk');
      if (!ms.length || !e || e.isB) return false;
      if (c.k === 'heal') {
        if (e.team !== team) return tell(team, 'Choisissez une unité alliée.');
        ms.filter((u) => u !== e).forEach((u) => give(u, { t: 'heal', tgt: e }, sh));
        return true;
      }
      if (!foe) return tell(team, 'Choisissez une unité ennemie.');
      if (isAir(e)) return tell(team, 'Un dirigeable est trop haut pour être converti.');
      const ok = ms.filter((u) => !convRefusal(u));
      if (!ok.length) return tell(team, convRefusal(ms[0]));
      ok.forEach((u) => give(u, { t: 'convert', tgt: e, p: 0 }, sh));
      return true;
    }
    case 'stop': case 'hold': us.forEach((u) => { clearQ(u); setOrder(u, { t: c.k === 'stop' ? 'idle' : 'hold' }); }); return us.length > 0;
    case 'ret': us.filter((u) => u.carry).forEach((u) => give(u, { t: 'gather', ph: 'ret' }, sh)); return true;
    case 'build': {
      const k = c.kind;
      if (!workers.length || !BUILDABLE.includes(k) || !Number.isInteger(c.tx) || !Number.isInteger(c.ty)) return false;
      const w = pickBuilder(workers, (c.tx + DEF[k].w / 2) * TS, (c.ty + DEF[k].h / 2) * TS, sh);
      if (G.plans.length > 150 || (sh && w.oq.length >= MAXQ)) return false;
      if (!reqMet(team, k)) return tell(team, `Nécessite : ${missing(team, k)}.`);
      if (!placeOk(k, c.tx, c.ty, team)) return tell(team, 'Emplacement impossible ici.');
      if (!afford(team, DEF[k].cost)) return tell(team, lackMsg(DEF[k].cost, team));
      pay(team, DEF[k].cost, 'b');
      const o = { t: 'build', b: mkPlan(k, team, c.tx, c.ty) };
      // Un paysan à la récolte part bâtir tout de suite ; ses autres ordres en cours sont respectés.
      if (sh && w.order.t === 'gather' && !w.oq.length) setOrder(w, o); else issue(w, o, sh);
      return true;
    }
    case 'train': {
      const k = c.what, b = pickTrainer(team, bs.filter((b) => (DEF[b.kind].train || []).includes(k) || (DEF[b.kind].up || []).includes(k)), k);
      if (!b) return false;
      const why = trainRefusal(team, b, k);
      if (why) return why === true ? false : tell(team, why);
      pay(team, costOf(team, k), DEF[k] ? 'u' : 'r');
      b.queue.push(k);
      return true;
    }
    case 'unq': {
      const b = bs[0];
      if (!b || !b.queue.length) return false;
      const k = b.queue.pop();
      refund(team, costOf(team, k), 1, DEF[k] ? 'u' : 'r');
      if (!b.queue.length) b.qp = 0;
      return true;
    }
    case 'cancel': {
      const b = bs[0];
      if (!b || b.done) return false;
      if (b.plan) { dropPlan(b); bus.msg('Plan retiré (coût entièrement remboursé).', '', team); return true; }
      refund(team, DEF[b.kind].cost, 0.75, 'b');
      freeBuilders(b);
      b.dead = true;
      freeB(b);
      bus.msg('Construction annulée (75 % remboursés).', '', team);
      return true;
    }
    case 'rally':
      if (x == null || y == null) return false;
      for (const b of bs) if (b.done && DEF[b.kind].train) b.rally = { x, y, mine: e && e.kind === 'mine' ? e : null, tree: treeAt(x, y, team) };
      return true;
  }
  return false;
}
/** Bâtiment qui prendra la commande : la file la plus courte parmi ceux qui peuvent l'accepter. */
function pickTrainer(team, bs, k) {
  const l = bs.filter((b) => b.done).sort((p, q) => p.queue.length - q.queue.length);
  return l.find((b) => !trainRefusal(team, b, k)) || l[0];
}
/** Raison d'un refus de formation ou de recherche (texte, true = refus muet), sinon null. */
export function trainRefusal(team, b, k) {
  if (UPG[k] && (researching(team, k) || lvl(team, k) >= UPG[k].max)) return true;
  if (!reqMet(team, k)) return `Nécessite : ${missing(team, k)}.`;
  if (k === 'militia' && militiaOf(b) >= MILITIA_MAX) return `Cette tour a déjà ${MILITIA_MAX} miliciens.`;
  if (b.queue.length >= 5) return 'File d’attente pleine (5 maximum).';
  if (!afford(team, costOf(team, k))) return lackMsg(costOf(team, k), team);
  if (DEF[k]) { const s = supply(team); if (s.used + DEF[k].sup > s.cap) return s.cap >= 100 ? 'Ravitaillement maximum atteint.' : 'Ravitaillement insuffisant : construisez une ferme.'; }
  return null;
}
export const researching = (team, k) => G.ents.some((e) => !e.dead && e.team === team && e.isB && e.queue.includes(k));

// ---- côté joueur : fabrique les commandes, donne le retour immédiat (marque, son) ----
export function mark(x, y, c) { G.marks.push({ x, y, c, t: 0.6 }); }
const ids = (l) => l.map((e) => e.id);
function send(c) {
  bus.act();
  if (G.remote) bus.send(c); else exec(ME, c);
}
/** Son d'un clic droit : dit ce qui a été ordonné et à qui. Les autres gestes sont muets. */
const voice = (what, l) => bus.sfx('o.' + what, l.find((u) => !civil(u.kind))?.kind || l[0]?.kind);
export function smart(units, x, y, sh, e) {
  const q = !!(sh || G.shiftLock), w = units.some((u) => u.kind === 'worker'), c = { k: 'smart', u: ids(units), x, y, q, e: e?.id };
  let col = '#78d08a', what = 'move';
  const mk = units.every((u) => u.kind === 'monk');
  if (mk && e && !e.isB && e.team === 1 - ME) (col = '#c79bff'), (what = 'convert');
  else if (mk && e && !e.isB && e.team === ME && e.hp < e.maxhp && !units.includes(e)) (col = '#ffe7a0'), (what = 'heal');
  else if (e && e.team === 1 - ME) (col = '#e45f4c'), (what = 'attack');
  else if (w && e && e.kind === 'mine') (col = '#efc94c'), (what = 'gold');
  else if (w && treeAt(x, y) != null) (col = '#b07a45'), (what = 'wood');
  else if (w && e && e.team === ME && e.isB && !e.done) (col = '#d3a748'), (what = 'build');
  else if (w && e && e.team === ME && e.isB && DEF[e.kind].drop && units.some((u) => u.carry)) (col = '#d3a748'), (what = 'ret');
  else if (w && e && e.team === ME && e.isB && e.done && e.hp < e.maxhp) (col = '#d3a748'), (what = 'build');
  mark(x, y, col);
  voice(what, units);
  send(c);
}
export function setRally(x, y, e) {
  mark(x, y, '#d3a748');
  bus.sfx('o.rally');
  send({ k: 'rally', b: ids(ownBlds()), x, y, e: e?.id });
}
export function doTarget(x, y, sh, e) {
  const m = G.mode, us = ownUnits(), q = !!(sh || G.shiftLock), c = { u: ids(us), x, y, q, e: e?.id };
  G.mode = null;
  if (m.cmd === 'amove') { mark(x, y, '#e45f4c'); send({ k: 'amove', ...c }); }
  else if (m.cmd === 'move') { mark(x, y, '#78d08a'); send({ k: 'move', ...c }); }
  else if (m.cmd === 'gather') {
    const g = e && e.kind === 'mine';
    if (g || treeAt(x, y) != null) { mark(x, y, g ? '#efc94c' : '#b07a45'); send({ k: 'gather', ...c }); }
    else bus.msg('Choisissez une mine d’or ou un arbre.', 'bad', ME);
  } else if (m.cmd === 'repair' || m.cmd === 'ground') {
    mark(x, y, m.cmd === 'repair' ? '#d3a748' : '#ff8a3c');
    send({ k: m.cmd, ...c });
  } else if (m.cmd === 'heal' || m.cmd === 'convert') {
    mark(x, y, m.cmd === 'heal' ? '#ffe7a0' : '#c79bff');
    send({ k: m.cmd, ...c });
  } else if (m.cmd === 'rally') setRally(x, y, e);
  bus.ui(true);
}
export function simple(k) {
  const us = ownUnits();
  if (!us.length) return;
  send({ k, u: ids(us), q: G.shiftLock });
  bus.ui(true);
}
export function startTarget(cmd) { G.mode = { t: 'target', cmd }; bus.ui(true); }
export function cancelMode() { G.mode = null; bus.ui(true); }
const refuse = (t) => bus.msg(t, 'bad', ME);
export function startPlace(k, wx, wy) {
  if (!reqMet(ME, k)) return refuse(`Nécessite : ${missing(ME, k)}.`);
  if (!afford(ME, DEF[k].cost)) return refuse(lackMsg(DEF[k].cost));
  G.mode = { t: 'place', kind: k, tx: 0, ty: 0, ok: false };
  moveGhost(wx, wy);
  const m = G.mode;
  if (!m.ok)
    outer: for (let r = 1; r <= 10; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !placeOk(k, m.tx + dx, m.ty + dy)) continue;
          m.tx += dx; m.ty += dy; m.ok = true;
          break outer;
        }
  bus.ui(true);
}
export const pendingBuilds = (team = ME) => G.plans.filter((p) => p.team === team);
export function placeOk(k, tx, ty, team = ME) {
  if (!canPlace(k, tx, ty, team, true)) return false;
  const d = DEF[k];
  return !pendingBuilds(team).some((o) => { const e = DEF[o.kind]; return tx < o.tx + e.w && tx + d.w > o.tx && ty < o.ty + e.h && ty + d.h > o.ty; });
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
  const m = G.mode;
  if (!m || m.t !== 'place') return;
  const span = m.kind === 'bridge'; // on pose les travées d'affilée, sans tenir Maj
  keep = !!(keep || G.shiftLock || span);
  const d = DEF[m.kind], cx = (m.tx + d.w / 2) * TS, cy = (m.ty + d.h / 2) * TS;
  m.ok = placeOk(m.kind, m.tx, m.ty);
  if (!m.ok) return refuse('Emplacement impossible ici.');
  const ws = ownUnits().filter((u) => u.kind === 'worker');
  if (!ws.length || !afford(ME, d.cost)) { G.mode = null; if (ws.length) refuse(lackMsg(d.cost)); return bus.ui(true); }
  mark(cx, cy, '#d3a748');
  send({ k: 'build', u: ids(ws), kind: m.kind, tx: m.tx, ty: m.ty, q: keep });
  if (keep) { m.ok = placeOk(m.kind, m.tx, m.ty); if (!G.shiftLock) G.placedQ = !span; } else { G.mode = null; G.menu = 'main'; }
  bus.ui(true);
}
export function queueAt(blds, k) {
  const b = pickTrainer(ME, blds, k);
  if (!b) return;
  const why = trainRefusal(ME, b, k);
  if (why) return why === true ? undefined : refuse(why);
  send({ k: 'train', b: ids(blds), what: k });
  bus.ui(true);
}
export function unqueue(b) { send({ k: 'unq', b: [b.id] }); bus.ui(true); }
export function cancelBuilding(b) { send({ k: 'cancel', b: [b.id] }); bus.ui(true); }
