// Statistiques de partie : compteurs par camp et relevés réguliers, tenus par celui qui simule.
import { DEF } from '../config.js';
import { G } from './state.js';

/** Civils : ceux qui ne combattent pas (paysans, moines, dirigeables). Le reste est militaire. */
export const isCivil = (kind) => kind === 'worker' || kind === 'monk' || kind === 'airship';
const MAX = 240; // relevés gardés au plus : au-delà, on en retire un sur deux et on double l'intervalle
export const SERIES = ['gold', 'wood', 'stockG', 'stockW', 'civ', 'mil', 'kills', 'lost', 'blds'];
export const newStats = () => [0, 1].map(() => ({
  gold: 0, wood: 0, made: 0, kills: 0, lost: 0, built: 0, razed: 0, bLost: 0,
  mk: {}, ls: {}, kl: {}, bt: {}, bl: {}, rz: {}, // par type : formés, perdus, éliminés ; bâtis, perdus, rasés
  conv: 0, taken: 0, own: 0, gone: 0, // convertis, perdus par conversion, tués par les nôtres, miliciens rentrés
  dmg: 0, dmgB: 0, hit: 0, heal: 0, mend: 0,
  sp: { u: [0, 0], b: [0, 0], r: [0, 0], m: [0, 0] }, // dépenses : unités, bâtiments, recherches, réparations
  popMax: 0, milMax: 0, idle: 0,
}));
export const newHist = () => ({ dt: 5, next: 0, t: [], s: [0, 1].map(() => Object.fromEntries(SERIES.map((k) => [k, []]))), ev: [] });
export const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
/** Fait marquant : [instant, camp, nature, détail]. */
export function mark(team, what, k, n) { if (team < 2 && G.hist.ev.length < 200) G.hist.ev.push([Math.round(G.time), team, what, k, n || 0]); }
export function spend(team, cat, c, f = 1) { const s = G.stats[team]?.sp[cat]; if (s) { s[0] += c[0] * f; s[1] += c[1] * f; } }
/** Relevé périodique ; force : dernier point, à la fin de la partie. */
export function sample(force) {
  const H = G.hist;
  if (!force && G.time < H.next) return;
  if (H.t.length >= MAX) {
    const odd = (a) => a.filter((_, i) => i % 2 === 0);
    H.t = odd(H.t);
    for (const s of H.s) for (const k of SERIES) s[k] = odd(s[k]);
    H.dt *= 2;
  }
  const last = H.t[H.t.length - 1] ?? 0, now = Math.round(G.time), n = [0, 1].map(() => ({ civ: 0, mil: 0, blds: 0, idle: 0 }));
  if (force && now === last && H.t.length) return;
  H.next = G.time + H.dt;
  for (const e of G.ents) {
    if (e.dead || e.team > 1) continue;
    const o = n[e.team];
    if (e.isB) { if (e.done && e.kind !== 'bridge') o.blds++; continue; }
    if (isCivil(e.kind)) o.civ++; else o.mil++;
    if (e.kind === 'worker' && e.order.t === 'idle') o.idle++;
  }
  H.t.push(now);
  for (const t of [0, 1]) {
    const S = G.stats[t], o = n[t], v = { gold: S.gold, wood: S.wood, stockG: Math.floor(G.res[t][0]), stockW: Math.floor(G.res[t][1]), civ: o.civ, mil: o.mil, kills: S.kills, lost: S.lost, blds: o.blds };
    for (const k of SERIES) H.s[t][k].push(v[k]);
    S.popMax = Math.max(S.popMax, o.civ + o.mil);
    S.milMax = Math.max(S.milMax, o.mil);
    S.idle += o.idle * (now - last);
  }
}
/** Version arrondie, prête à être envoyée à l'invité. */
export function packStats() {
  const r = (v) => (typeof v === 'number' ? Math.round(v) : Array.isArray(v) ? v.map(r) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, r(x)])));
  return { st: G.stats.map(r), hist: { dt: G.hist.dt, t: G.hist.t, s: G.hist.s, ev: G.hist.ev } };
}
export const byType = (o, civil) => Object.entries(o || {}).reduce((n, [k, v]) => n + (DEF[k] && isCivil(k) === civil ? v : 0), 0);
