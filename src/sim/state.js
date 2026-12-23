// État partagé de la simulation. Aucun accès au DOM : le module tourne aussi sous Node (tests).
import { NT, MW, MH, TS } from '../config.js';
export let G = null;
export function setG(g) {
  G = g;
}
// Le jeu branche ici l'interface, le son et les effets 3D.
export const bus = { msg() {}, sfx() {}, ui() {}, fx() {}, tree() {},
  built() {} };
export const terrain = new Uint8Array(NT),
  wood = new Uint16Array(NT),
  bmap = new Int32Array(NT),
  stump = new Uint8Array(NT);
export const vis = new Uint8Array(NT),
  expl = new Uint8Array(NT);
export function hsh(x, y, s) {
  let n = (x * 374761393 + y * 668265263 + (s | 0) * 982451653) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const tIdx = (x, y) => y * MW + x;
export const tileOf = (v) => clamp(Math.floor(v / TS), 0, MW - 1);
