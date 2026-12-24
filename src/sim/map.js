// Génération procédurale de la carte, symétrique par rotation de 180°.
import { MW, MH, NT, GRASS, WATER, TREE } from '../config.js';
import { terrain, wood, bmap, stump, deck, tIdx } from './state.js';
export let gnoise = () => 0.5;
export function mulberry(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function noise2(R, n) {
  const g = new Float32Array((n + 1) * (n + 1));
  for (let i = 0; i < g.length; i++) g[i] = R();
  return (u, v) => {
    const x = u * n,
      y = v * n,
      xi = Math.min(n - 1, x | 0),
      yi = Math.min(n - 1, y | 0);
    let fx = x - xi,
      fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = g[yi * (n + 1) + xi],
      b = g[yi * (n + 1) + xi + 1],
      c = g[(yi + 1) * (n + 1) + xi],
      d = g[(yi + 1) * (n + 1) + xi + 1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}
export function hsh(x, y, s) {
  let n = (x * 374761393 + y * 668265263 + (s | 0) * 982451653) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

// ============ CARTE ============
export function genMap(seed) {
  const R = mulberry(seed);
  const nA = noise2(R, 5),
    nB = noise2(R, 9),
    nC = noise2(R, 4),
    nD = noise2(R, 11),
    nG = noise2(R, 7);
  gnoise = (x, y) => nG(x / MW, y / MH);
  terrain.fill(GRASS);
  wood.fill(0);
  bmap.fill(0);
  stump.fill(0);
  deck.fill(0);
  for (let y = 0; y < MH; y++)
    for (let x = 0; x < MW; x++) {
      const u = x / MW,
        v = y / MH,
        wv = nA(u, v) * 0.7 + nB(u, v) * 0.3,
        tv = nC(u, v) * 0.6 + nD(u, v) * 0.4;
      terrain[tIdx(x, y)] = wv > 0.66 ? WATER : tv > 0.58 ? TREE : GRASS;
    }
  const set = (x, y, t) => {
    if (x >= 0 && y >= 0 && x < MW && y < MH) terrain[tIdx(x, y)] = t;
  };
  for (let y = 41; y <= 46; y++) for (let x = 1; x <= 16; x++) if (R() < 0.85) set(x, y, TREE);
  for (let y = 46; y <= 62; y++) for (let x = 1; x <= 2; x++) set(x, y, TREE);
  const clearC = (cx, cy, r) => {
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) set(x, y, GRASS);
  };
  const carve = (x0, y0, x1, y1, r) => {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      clearC(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r);
    }
  };
  clearC(9, 54, 7.5);
  clearC(15, 54, 4);
  carve(8, 54, 32, 32, 1.8);
  carve(8, 54, 7, 33, 1.5);
  carve(8, 54, 40, 50, 1.5);
  carve(40, 50, 57, 33, 1.5);
  clearC(18, 35, 3.5);
  clearC(41, 53, 3.5);
  carve(10, 52, 18, 35, 1.2);
  carve(40, 50, 41, 53, 1.2);
  clearC(32, 32, 3);
  for (let i = 0; i < MW; i++) {
    set(i, 0, TREE);
    set(i, MH - 1, TREE);
    set(0, i, TREE);
    set(MW - 1, i, TREE);
  }
  for (let i = NT / 2; i < NT; i++) terrain[NT - 1 - i] = terrain[i];
  for (let i = 0; i < NT; i++) if (terrain[i] === TREE) wood[i] = 100;
}
