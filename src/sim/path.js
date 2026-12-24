// Recherche de chemin A*, lissage et déplacement.
import { MW, MH, NT, TS, GRASS } from '../config.js';
import { terrain, bmap, deck, clamp, tileOf } from './state.js';
export const passable = (x, y) => x >= 0 && y >= 0 && x < MW && y < MH && (terrain[y * MW + x] === GRASS || deck[y * MW + x] === 1) && bmap[y * MW + x] === 0;
const gS = new Float32Array(NT),
  from = new Int32Array(NT),
  mk = new Uint32Array(NT),
  clos = new Uint32Array(NT);
let pgen = 1;
const HP = [],
  HF = [];
function hpush(i, f) {
  HP.push(i);
  HF.push(f);
  let k = HP.length - 1;
  while (k > 0) {
    const p = (k - 1) >> 1;
    if (HF[p] <= HF[k]) break;
    let t = HP[p];
    HP[p] = HP[k];
    HP[k] = t;
    t = HF[p];
    HF[p] = HF[k];
    HF[k] = t;
    k = p;
  }
}
function hpop() {
  const top = HP[0],
    li = HP.pop(),
    lf = HF.pop();
  if (HP.length) {
    HP[0] = li;
    HF[0] = lf;
    let k = 0;
    const n = HP.length;
    for (;;) {
      const l = 2 * k + 1,
        r = l + 1;
      let m = k;
      if (l < n && HF[l] < HF[m]) m = l;
      if (r < n && HF[r] < HF[m]) m = r;
      if (m === k) break;
      let t = HP[m];
      HP[m] = HP[k];
      HP[k] = t;
      t = HF[m];
      HF[m] = HF[k];
      HF[k] = t;
      k = m;
    }
  }
  return top;
}
const DX = new Int8Array([1, -1, 0, 0, 1, 1, -1, -1]),
  DY = new Int8Array([0, 0, 1, -1, 1, -1, 1, -1]),
  DC = new Float64Array([1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414]);
const OX = [0, 5, -5, 5, -5],
  OY = [0, 5, -5, -5, 5];
export let lastReached = false;
function astar(sx, sy, goal, hx, hy, maxN) {
  pgen++;
  HP.length = 0;
  HF.length = 0;
  const H = (x, y) => {
    const dx = Math.abs(x - hx),
      dy = Math.abs(y - hy);
    return dx + dy - 0.586 * Math.min(dx, dy);
  };
  const s = sy * MW + sx;
  gS[s] = 0;
  mk[s] = pgen;
  from[s] = -1;
  hpush(s, H(sx, sy));
  let best = s,
    bestH = 1e9,
    n = 0;
  lastReached = false;
  while (HP.length) {
    const c = hpop();
    if (clos[c] === pgen) continue;
    clos[c] = pgen;
    const cx = c % MW,
      cy = (c / MW) | 0;
    if (goal(cx, cy)) {
      best = c;
      lastReached = true;
      break;
    }
    const hh = H(cx, cy);
    if (hh < bestH) {
      bestH = hh;
      best = c;
    }
    if (++n > maxN) break;
    for (let q = 0; q < 8; q++) {
      const dx = DX[q],
        dy = DY[q],
        cost = DC[q],
        nx = cx + dx,
        ny = cy + dy;
      if (!passable(nx, ny)) continue;
      if (dx && dy && (!passable(cx + dx, cy) || !passable(cx, cy + dy))) continue;
      const ni = ny * MW + nx;
      if (clos[ni] === pgen) continue;
      const g = gS[c] + cost;
      if (mk[ni] !== pgen || g < gS[ni]) {
        mk[ni] = pgen;
        gS[ni] = g;
        from[ni] = c;
        hpush(ni, g + H(nx, ny));
      }
    }
  }
  const out = [];
  for (let c = best; c !== -1 && c !== s; c = from[c]) out.push(c);
  out.reverse();
  return out;
}
export function lineClear(x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0),
    n = Math.ceil(d / 8);
  for (let i = 1; i <= n; i++) {
    const t = i / n,
      x = x0 + (x1 - x0) * t,
      y = y0 + (y1 - y0) * t;
    for (let q = 0; q < 5; q++) if (!passable(Math.floor((x + OX[q]) / TS), Math.floor((y + OY[q]) / TS))) return false;
  }
  return true;
}
export let pathBudget = 0;
export function findPath(u, goal, hx, hy) {
  const sx = tileOf(u.x),
    sy = tileOf(u.y);
  if (goal(sx, sy)) {
    lastReached = true;
    return [];
  }
  if (pathBudget <= 0) return null;
  pathBudget--;
  const raw = astar(sx, sy, goal, clamp(hx | 0, 0, MW - 1), clamp(hy | 0, 0, MH - 1), 2600);
  const pts = raw.map((i) => [((i % MW) + 0.5) * TS, (((i / MW) | 0) + 0.5) * TS]);
  const out = [];
  let cx = u.x,
    cy = u.y,
    i = 0;
  while (i < pts.length) {
    let j = Math.min(pts.length - 1, i + 10);
    while (j > i && !lineClear(cx, cy, pts[j][0], pts[j][1])) j--;
    out.push(pts[j]);
    cx = pts[j][0];
    cy = pts[j][1];
    i = j + 1;
  }
  return out;
}
export function goalRect(tx, ty, w, h, r) {
  const r2 = r * r;
  return (x, y) => {
    const dx = Math.max(tx - x, 0, x - (tx + w - 1)),
      dy = Math.max(ty - y, 0, y - (ty + h - 1));
    return dx * dx + dy * dy <= r2;
  };
}
export function goalEnt(t, r) {
  return t.isB ? goalRect(t.tx, t.ty, t.w, t.h, r) : goalRect(tileOf(t.x), tileOf(t.y), 1, 1, r);
}
export function moveAlong(u, dt, spd) {
  const p = u.path;
  if (!p || u.pi >= p.length) return true;
  let rem = spd * dt;
  while (rem > 0 && u.pi < p.length) {
    const tx = p[u.pi][0],
      ty = p[u.pi][1],
      dx = tx - u.x,
      dy = ty - u.y,
      d = Math.hypot(dx, dy);
    if (d > 5) u.dir = Math.atan2(dy, dx); // trop près du but, le cap ne veut plus rien dire
    if (u.pi < p.length - 1 && d < 9) {
      u.pi++; // point de passage frôlé : inutile de revenir dessus après un écart
      continue;
    }
    if (d <= rem) {
      u.x = tx;
      u.y = ty;
      u.pi++;
      rem -= d;
    } else {
      u.x += (dx / d) * rem;
      u.y += (dy / d) * rem;
      rem = 0;
    }
  }
  u.moving = true;
  return u.pi >= p.length;
}
export function approach(u, dt, spd, x0, y0, w, h) {
  steer(u, clamp(u.x, x0, x0 + w), clamp(u.y, y0, y0 + h), spd * dt);
  u.apT = (u.apT || 0) + dt;
  if (u.apT > 1.5) {
    u.apT = 0;
    u.path = null;
    u.fail++;
  }
}
export function steer(u, x, y, step) {
  const dx = x - u.x,
    dy = y - u.y,
    d = Math.hypot(dx, dy);
  if (d < 1) return;
  const s = Math.min(step, d);
  u.x += (dx / d) * s;
  u.y += (dy / d) * s;
  if (d > 1.5) u.dir = Math.atan2(dy, dx);
  u.moving = true;
}
export function nearestFree(tx, ty, maxR = 12) {
  if (passable(tx, ty)) return [tx, ty];
  for (let r = 1; r <= maxR; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (passable(tx + dx, ty + dy)) return [tx + dx, ty + dy];
      }
  return null;
}
export function resetPathBudget(n) {
  pathBudget = n;
}
