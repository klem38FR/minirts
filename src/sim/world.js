// Boucle de simulation à pas fixe, création de partie, conditions de victoire.
import { TS, DIFF } from '../config.js';
import { G, setG, bus, EXPL, VIS, tileOf } from './state.js';
import { genMap } from './map.js';
import { nearestFree, resetPathBudget } from './path.js';
import { mkUnit, mkBuilding, updUnit, updBuilding, updProj, separate, updVis, rebuildGrid } from './core.js';
import { aiTick } from './ai.js';
import { newStats, newHist, sample } from './stats.js';
export const STEP = 1 / 30;
export function step(dt = STEP) {
  G.time += dt;
  G.tick++;
  resetPathBudget(18);
  for (const e of G.ents) if (e.cv) e.cv = 0;
  rebuildGrid();
  // Départ tournant : le budget de recherche de chemin ne profite pas toujours aux mêmes unités.
  const E = G.ents,
    n = E.length,
    s = n ? (G.tick * 7) % n : 0;
  for (let k = 0; k < n; k++) {
    const e = E[(k + s) % n];
    if (e.dead) continue;
    if (e.isB) {
      if (e.kind !== 'mine') updBuilding(e, dt);
    } else {
      e.px = e.x;
      e.py = e.y;
      updUnit(e, dt);
    }
  }
  separate();
  updProj(dt);
  for (const e of G.ents) if (!e.isB) e.dist += Math.hypot(e.x - e.px, e.y - e.py);
  for (const d of G.decals) d.t -= dt;
  G.decals = G.decals.filter((d) => d.t > 0);
  for (const m of G.marks) m.t -= dt;
  G.marks = G.marks.filter((m) => m.t > 0);
  for (const p of G.pings) p.t -= dt;
  G.pings = G.pings.filter((p) => p.t > 0);
  if (G.ents.some((e) => e.dead))
    G.ents = G.ents.filter((e) => {
      if (e.dead) G.byId.delete(e.id);
      return !e.dead;
    });
  if ((G.visT -= dt) <= 0) {
    G.visT = 0.2;
    updVis();
  }
  if ((G.aiT -= dt) <= 0) {
    G.aiT = 1;
    if (G.ai) aiTick();
  }
  sample();
  if ((G.endT -= dt) <= 0) {
    G.endT = 1;
    checkEnd();
  }
}
// Seuls de vrais bâtiments maintiennent un camp en vie : ni les ponts, ni les dirigeables, ni aucune unité.
const holds = (e) => e.isB && e.kind !== 'bridge';
export function checkEnd() {
  const p = G.ents.some((e) => !e.dead && e.team === 0 && holds(e)),
    a = G.ents.some((e) => !e.dead && e.team === 1 && holds(e));
  if (!a || !p) {
    G.state = 'end';
    G.winner = a ? 1 : 0;
    sample(true);
    bus.end(G.winner);
  }
}
export function newState(diff, state, mp = false) {
  return {
    state,
    diff,
    cfg: DIFF[diff],
    ents: [],
    byId: new Map(),
    nid: 1,
    time: 0,
    res: [[...DIFF.normal.start], [...DIFF[diff].start]],
    upg: [{}, {}],
    sel: [],
    mode: null,
    menu: 'main',
    tick: 0,
    visV: 0,
    proj: [],
    decals: [],
    marks: [],
    pings: [],
    visT: 0,
    aiT: 2,
    endT: 3,
    speed: G ? G.speed : 1,
    paused: false,
    box: null,
    groups: {},
    plans: [],
    alertT: [-99, -99],
    hurtT: [-99, -99],
    mp,
    remote: false,
    wait: null,
    snapAt: 0,
    snapDt: 0.1,
    alertPos: null,
    lastTouch: false,
    shiftLock: false,
    stats: newStats(),
    hist: newHist(),
    ai: mp ? null : { att: new Set(), next: DIFF[diff].first, wave: DIFF[diff].wave, home: [56, 10] },
  };
}
export function setupWorld(seed) {
  genMap(seed);
  for (const a of [...VIS, ...EXPL]) a.fill(0);
  const gold = [
    [14, 53, 12000],
    [47, 8, 12000],
    [17, 34, 9000],
    [44, 27, 9000],
    [40, 52, 9000],
    [21, 9, 9000],
  ];
  for (const [x, y, g] of gold) {
    const m = mkBuilding('mine', 2, x, y, true);
    m.gold = g;
  }
  const h0 = mkBuilding('hall', 0, 6, 52, true),
    h1 = mkBuilding('hall', 1, 54, 8, true);
  for (const [h, team] of [
    [h0, 0],
    [h1, 1],
  ])
    for (let i = 0; i < 4; i++) {
      // Alignés au pied de l'hôtel de ville, face au joueur : au sud pour le bleu, au nord pour le
      // rouge, dont la vue de départ est tournée d'un demi-tour.
      const s = team ? -1 : 1,
        x = h.x + s * (i - 1.5) * TS,
        y = h.y + s * 3.1 * TS,
        f = nearestFree(tileOf(x), tileOf(y)),
        ok = f[0] === tileOf(x) && f[1] === tileOf(y);
      const u = mkUnit('worker', team, ok ? x : (f[0] + 0.5) * TS, ok ? y : (f[1] + 0.5) * TS);
      u.dir = (s * Math.PI) / 2;
    }
  return h0;
}

export function createGame(diff, seed, state = 'play', mp = false) {
  const g = newState(diff, state, mp);
  setG(g);
  const hall = setupWorld(seed);
  rebuildGrid();
  updVis();
  return hall;
}
