// Synchronisation. L'hôte (camp 0) simule tout et envoie au camp 1 des instantanés différentiels.
// L'invité ne reçoit que ce que son camp voit : le brouillard de guerre est appliqué chez l'hôte.
import { TS, MW, NT, DEF, UPG, GRASS, TREE, WATER, CONV } from '../config.js';
import { G, setG, bus, terrain, wood, bmap, stump, deck, VIS, tIdx, tileOf, ME } from '../sim/state.js';
import { genMap } from '../sim/map.js';
import { newState } from '../sim/world.js';
import { seeEnt, seenBy, freeB, updVis, rebuildGrid, lvl } from '../sim/core.js';

const KINDS = Object.keys(DEF), ITEMS = [...KINDS, ...Object.keys(UPG)];
const ORD = ['idle', 'move', 'amove', 'attack', 'gather', 'build', 'hold', 'heal', 'convert', 'ground'];
export const SNAP_EVERY = 3; // pas de simulation entre deux instantanés : 10 par seconde
const r1 = (v) => Math.round(v * 10) / 10;

// ---- hôte ----
function order(o, full) {
  const t = ORD.indexOf(o.t);
  if (!full || o.t === 'idle' || o.t === 'hold') return [t];
  if (o.t === 'move' || o.t === 'amove' || o.t === 'ground') return [t, Math.round(o.x), Math.round(o.y), o.tgt ? 1 : 0];
  if (o.t === 'attack') return [t, Math.round(o.tgt.x), Math.round(o.tgt.y), KINDS.indexOf(o.tgt.kind)];
  if (o.t === 'gather') return o.mine ? [t, o.mine.x, o.mine.y, 1] : o.tree != null ? [t, o.tree, 0, 2] : [t, o.drop ? o.drop.x : 0, o.drop ? o.drop.y : 0, 3];
  if (o.t === 'heal' || o.t === 'convert') return [t, Math.round(o.tgt.x), Math.round(o.tgt.y), KINDS.indexOf(o.tgt.kind), o.p ? Math.round((o.p / CONV.time) * 20) / 20 : 0];
  const b = o.b;
  return [t, b.tx, b.ty, KINDS.indexOf(b.kind), b.id, o.rep ? 1 : 0];
}
function record(e, full) {
  const k = KINDS.indexOf(e.kind);
  if (e.kind === 'mine') return [e.id, k, 2, e.tx, e.ty, e.gold];
  if (e.isB) return [e.id, k, e.team, e.tx, e.ty, Math.ceil(e.hp), e.plan ? 2 : e.done ? 1 : 0, Math.round(e.prog * 200) / 200, full ? e.queue.map((q) => ITEMS.indexOf(q)) : 0, full ? r1(e.qp) : 0, full && e.rally ? [Math.round(e.rally.x), Math.round(e.rally.y)] : 0, e.maxhp];
  return [e.id, k, e.team, r1(e.x), r1(e.y), Math.round(e.dir * 100) / 100, Math.ceil(e.hp), (e.moving ? 1 : 0) | (e.working ? 2 : 0) | (e.inside ? 4 : 0), e.carry ? (e.carry.t === 'g' ? e.carry.n : -e.carry.n) : 0, Math.round(e.atkAt * 100) / 100, order(e.order, full), full ? e.oq.map((o) => order(o, true)) : 0, e.maxhp, Math.round(e.cv * 20) / 20, full && e.rest > G.time ? r1(e.rest) : 0, full && e.until ? [r1(e.until), e.src] : 0];
}
export class HostSync {
  constructor() { this.reset(); }
  reset() { this.known = new Map(); this.ev = []; this.shots = new WeakSet(); this.up = ''; this.gear = 0; }
  /** Événement ponctuel pour l'invité. */
  event(...a) { if (this.ev.length < 400) this.ev.push(a); }
  sees(x, y) { return !!VIS[1][tIdx(tileOf(x), tileOf(y))]; }
  snapshot() {
    const e = [], x = [], p = [], live = new Set();
    for (const en of G.plans.length ? [...G.ents, ...G.plans.filter((q) => q.team === 1)] : G.ents) {
      if (en.dead || (en.team === 0 && (en.inside || !seeEnt(en, 1)))) continue;
      live.add(en.id);
      const s = JSON.stringify(record(en, en.team === 1)), k = this.known.get(en.id);
      if (k && k.s === s) continue;
      this.known.set(en.id, { s, b: en.isB && en.team !== 1 ? en : null });
      e.push(s);
    }
    for (const [id, k] of this.known) {
      if (live.has(id)) continue;
      // Un bâtiment ennemi hors de vue reste affiché dans son dernier état connu, même détruit, jusqu'à revoir l'endroit.
      if (k.b) { let v = false; for (let j = 0; j < k.b.h && !v; j++) for (let i = 0; i < k.b.w; i++) if (VIS[1][tIdx(k.b.tx + i, k.b.ty + j)]) v = true; if (!v && k.b.kind !== 'mine') continue; }
      const en = G.byId.get(id);
      x.push([id, !en || en.dead ? 1 : 0]);
      this.known.delete(id);
    }
    for (const q of G.proj) if (!this.shots.has(q)) { this.shots.add(q); if (q.team === 1 || this.sees(q.x, q.y) || this.sees(q.tx, q.ty)) p.push([q.k === 'stone' ? 1 : 0, Math.round(q.sx), Math.round(q.sy), Math.round(q.tx), Math.round(q.ty), Math.round(q.t * 1e3) / 1e3, Math.round(q.T * 1e3) / 1e3, q.att && q.att.isB ? 1 : 0, q.tgt && q.tgt.isB ? 1 : 0, q.team, q.fire ? 1 : 0, q.air ? 1 : 0]); }
    const up = JSON.stringify(G.upg[1]), o = { k: 's', T: Math.round(G.time * 1e3) / 1e3, r: G.res[1].map(Math.floor) };
    if (up !== this.up) o.up = JSON.parse((this.up = up));
    // L'équipement adverse n'est connu qu'à la vue d'un soldat qui le porte.
    const gear = lvl(0, 'upAtk') * 8 + lvl(0, 'upArm');
    if (gear !== this.gear && G.ents.some((q) => q.team === 0 && !q.dead && (q.kind === 'soldier' || q.kind === 'archer' || q.kind === 'knight') && seeEnt(q, 1))) o.g = this.gear = gear;
    if (e.length) o.e = e.map((s) => JSON.parse(s));
    if (x.length) o.x = x;
    if (p.length) o.p = p;
    if (this.ev.length) { o.v = this.ev; this.ev = []; }
    return o;
  }
  /** Départ ou reprise : terrain actuel et instantané complet. */
  start(seed) {
    this.reset();
    let t = '';
    for (let i = 0; i < NT; i++) t += terrain[i] === GRASS && stump[i] ? 3 : terrain[i];
    return { k: 'start', seed, t, s: this.snapshot() };
  }
}

// ---- invité ----
const n = (v, d = 0) => (Number.isFinite(v) ? v : d);
function readOrder(a) {
  const t = ORD[a?.[0]] || 'idle', [, x, y, q, b, rep] = a || [];
  if (t === 'ground') return { t, x: n(x), y: n(y) };
  if (t === 'move' || t === 'amove') return { t, x: n(x), y: n(y), tgt: q ? { x: n(x), y: n(y) } : null };
  if (t === 'attack') return { t, tgt: { x: n(x), y: n(y), kind: KINDS[q] || 'worker', dead: false } };
  if (t === 'gather') return q === 1 ? { t, mine: { x: n(x), y: n(y) } } : q === 2 ? { t, tree: n(x) } : { t, drop: { x: n(x), y: n(y) } };
  if (t === 'heal' || t === 'convert') return { t, tgt: { x: n(x), y: n(y), kind: KINDS[q] || 'worker', dead: false }, p: n(b) * CONV.time };
  if (t === 'build') { const kind = KINDS[q]; return DEF[kind]?.B ? { t, b: G.byId.get(b) || { kind, tx: n(x), ty: n(y) }, rep: !!rep } : { t: 'idle' }; }
  return { t };
}
export const alpha = (now) => Math.max(0, Math.min(1, (now - G.snapAt) / 1000 / G.snapDt));
export function applyStart(m, now) {
  const g = newState('normal', 'play', true);
  g.remote = true;
  setG(g);
  genMap(m.seed | 0);
  for (let i = 0; i < NT; i++) { const c = +m.t[i]; terrain[i] = c === TREE ? TREE : c === WATER ? WATER : GRASS; stump[i] = c === 3 ? 1 : 0; wood[i] = c === TREE ? 100 : 0; }
  bmap.fill(0);
  deck.fill(0);
  for (const a of VIS) a.fill(0);
  applySnap(m.s, now, true);
  rebuildGrid();
  updVis();
}
function make(id, kind, team, plan) {
  const d = DEF[kind], base = { id, kind, team, dead: false, hp: d.hp, maxhp: d.hp, flash: 0, isB: !!d.B };
  const e = d.B ? { ...base, w: d.w, h: d.h, r: (d.w * TS) / 2, queue: [], qp: 0, rally: null, seen: 0, done: true, prog: 1, gold: 0, plan: !!plan } : { ...base, r: d.r, oq: [], order: { t: 'idle' }, carry: null, dist: 0, atkAt: -99, dir: 0, cd: 0, cv: 0, rest: 0, until: 0, src: 0, fresh: true };
  (plan ? G.plans : G.ents).push(e);
  G.byId.set(id, e);
  return e;
}
const settle = (e, first) => {
  for (let y = e.ty; y < e.ty + e.h; y++) for (let x = e.tx; x < e.tx + e.w; x++) if (tIdx(x, y) < NT) bmap[tIdx(x, y)] = e.id;
  if (!first) bus.built(e);
};
export function applySnap(m, now, first) {
  const al = first ? 1 : alpha(now), gap = (now - G.snapAt) / 1000;
  for (const u of G.ents) if (!u.isB) { const dx = u.x - u.px, dy = u.y - u.py; u.dist -= (1 - al) * Math.hypot(dx, dy); u.px += dx * al; u.py += dy * al; u.x = u.px + dx * (1 - al); u.y = u.py + dy * (1 - al); }
  if (!first && gap < 0.5) G.snapDt = G.snapDt * 0.9 + Math.max(0.06, gap) * 1.15 * 0.1;
  G.snapAt = now;
  G.time = n(m.T);
  G.res[1] = [n(m.r?.[0]), n(m.r?.[1])];
  if (m.up) for (const k in UPG) G.upg[1][k] = n(m.up[k]);
  if (Number.isInteger(m.g)) G.upg[0] = { upAtk: (m.g >> 3) & 7, upArm: m.g & 7 };
  for (const a of m.e || []) {
    const kind = KINDS[a[1]], id = a[0];
    if (!kind || !Number.isInteger(id)) continue;
    const e = G.byId.get(id) || make(id, kind, n(a[2]), a[6] === 2 && DEF[kind].B);
    if (e.isB) {
      if (e.tx == null) {
        e.tx = n(a[3]) | 0; e.ty = n(a[4]) | 0; e.x = (e.tx + e.w / 2) * TS; e.y = (e.ty + e.h / 2) * TS;
        if (!e.plan) settle(e, first);
      } else if (e.plan && a[6] !== 2) {
        e.plan = false; // le premier coup de marteau a été donné
        G.plans = G.plans.filter((q) => q !== e);
        G.ents.push(e);
        settle(e, first);
      }
      if (kind === 'mine') { e.gold = n(a[5]); continue; }
      const hp = n(a[5]); if (hp < e.hp && !first) e.flash = 0.12; e.hp = hp;
      e.maxhp = n(a[11], e.maxhp); e.done = a[6] === 1; if (kind === 'bridge' && e.done && !deck[tIdx(e.tx, e.ty)]) { freeB(e); deck[tIdx(e.tx, e.ty)] = 1; } e.prog = n(a[7], 1); e.queue = (a[8] || []).map((i) => ITEMS[i]).filter(Boolean); e.qp = n(a[9]);
      e.rally = a[10] ? { x: n(a[10][0]), y: n(a[10][1]) } : null;
      continue;
    }
    if (e.team !== a[2]) { e.team = n(a[2]); G.sel = G.sel.filter((q) => q !== e); }
    const x = n(a[3]), y = n(a[4]), hp = n(a[6]);
    if (e.fresh || Math.hypot(x - e.px, y - e.py) > 3 * TS) { e.px = x; e.py = y; e.fresh = false; }
    e.x = x; e.y = y; e.dir = n(a[5]);
    if (hp < e.hp && !first) e.flash = 0.12; e.hp = hp;
    e.moving = !!(a[7] & 1); e.working = !!(a[7] & 2); e.inside = !!(a[7] & 4);
    const c = n(a[8]); e.carry = c ? { t: c > 0 ? 'g' : 'w', n: Math.abs(c) } : null;
    e.atkAt = n(a[9], -99); e.order = readOrder(a[10]); e.oq = (a[11] || []).map(readOrder);
    e.maxhp = n(a[12], e.maxhp); e.cv = n(a[13]); e.rest = n(a[14]); e.until = a[15] ? n(a[15][0]) : 0; e.src = a[15] ? n(a[15][1]) : 0;
  }
  for (const u of G.ents) if (!u.isB) u.dist += Math.hypot(u.x - u.px, u.y - u.py);
  for (const [id, died] of m.x || []) { const e = G.byId.get(id); if (!e) continue; e.dead = true; if (!died) e.hidden = true; if (e.plan) G.plans = G.plans.filter((q) => q !== e); else if (e.isB) { freeB(e); if (e.kind === 'bridge') deck[tIdx(e.tx, e.ty)] = 0; } G.byId.delete(id); }
  if (m.x) G.ents = G.ents.filter((e) => !e.dead);
  for (const a of m.p || []) G.proj.push({ k: a[0] ? 'stone' : 'arrow', sx: n(a[1]), sy: n(a[2]), tx: n(a[3]), ty: n(a[4]), t: n(a[5]), T: Math.max(0.05, n(a[6], 0.5)), att: { isB: !!a[7] }, tgt: { isB: !!a[8] }, team: n(a[9]), fire: !!a[10], air: !!a[11] });
  for (const v of m.v || []) event(v);
}
function event([t, a, b, c, d, e]) {
  if (t === 'm') bus.msg(String(a).slice(0, 200), b === 'bad' || b === 'good' ? b : '', ME);
  else if (t === 'f') { const en = G.byId.get(d) || (DEF[KINDS[e]]?.B ? { kind: KINDS[e], isB: true, w: DEF[KINDS[e]].w } : null); if (en || a === 'impact') bus.fx(String(a), n(b), n(c), en); }
  else if (t === 'c') bus.cue(String(a), n(b), n(c), n(d));
  else if (t === 't') { if (a >= 0 && a < NT && terrain[a] === TREE) { terrain[a] = GRASS; stump[a] = 1; wood[a] = 0; bus.tree(a); } }
  else if (t === 'a') bus.alert(ME, n(a), n(b), !!c);
  else if (t === 'd') { const kind = KINDS[c]; if (a === 'rubble') G.decals.push({ k: 'rubble', x: n(b[0]), y: n(b[1]), w: n(d, 2), t: 30, id: n(b[2]), team: n(e) }); else if (kind && !DEF[kind].B) G.decals.push({ k: 'corpse', kind, x: n(b[0]), y: n(b[1]), dir: n(d), t: 12, at: G.time, team: n(e), id: n(b[2]) }); }
}
/** Branche les événements de la simulation vers l'invité, en ne laissant passer que ce qu'il perçoit. */
export function hostEvents(h) {
  return {
    msg: (t, cls) => h.event('m', t, cls || ''),
    fx: (t, x, y, e) => { if (h.sees(x, y)) h.event('f', t, Math.round(x), Math.round(y), e ? e.id : 0, e ? KINDS.indexOf(e.kind) : 0); },
    cue: (name, x, y, k) => { if (h.sees(x, y)) h.event('c', name, Math.round(x), Math.round(y), k); },
    tree: (i) => h.event('t', i),
    alert: (x, y, big) => h.event('a', Math.round(x), Math.round(y), big ? 1 : 0),
    decal: (d) => { if (d.team === 1 || h.sees(d.x, d.y)) h.event('d', d.k, [Math.round(d.x), Math.round(d.y), d.id], KINDS.indexOf(d.kind), d.k === 'rubble' ? d.w : r1(d.dir), d.team); },
  };
}
/** Temps local de l'invité entre deux instantanés : projectiles, marques, visibilité. */
export function clientTick(dt) {
  G.time += dt;
  for (const p of G.proj) p.t += dt;
  G.proj = G.proj.filter((p) => p.t < p.T);
  for (const e of G.ents) e.flash = Math.max(0, e.flash - dt);
  for (const l of ['decals', 'marks', 'pings']) { for (const d of G[l]) d.t -= dt; G[l] = G[l].filter((d) => d.t > 0); }
  if ((G.visT -= dt) <= 0) { G.visT = 0.2; updVis(); }
}
