// État partagé de la simulation. Aucun accès au DOM : le module tourne aussi sous Node (tests).
import { NT, MW, MH, TS } from '../config.js';
export let G = null;
export function setG(g) {
  G = g;
}
// Le jeu branche ici l'interface, le son et les effets 3D.
// msg(texte, style, camp) · sfx(nom, type) son du joueur local · alert(camp, x, y, premier) · cue(nom, x, y, rang) son situé
export const bus = { msg() {}, sfx() {}, cue() {}, ui() {}, fx() {}, tree() {}, built() {}, decal() {}, alert() {}, send() {}, act() {}, end() {} };
export const terrain = new Uint8Array(NT),
  wood = new Uint16Array(NT),
  bmap = new Int32Array(NT),
  stump = new Uint8Array(NT),
  deck = new Uint8Array(NT); // ponts achevés : l'eau y devient praticable
// Visibilité par camp. vis et expl désignent celles du joueur local (ME).
export const VIS = [new Uint8Array(NT), new Uint8Array(NT)],
  EXPL = [new Uint8Array(NT), new Uint8Array(NT)];
export let ME = 0,
  vis = VIS[0],
  expl = EXPL[0];
export function setMe(t) {
  ME = t;
  vis = VIS[t];
  expl = EXPL[t];
}
export const own = (e) => e.team === ME;
export const foe = (e) => e.team !== ME && e.team !== 2;
export function hsh(x, y, s) {
  let n = (x * 374761393 + y * 668265263 + (s | 0) * 982451653) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const tIdx = (x, y) => y * MW + x;
export const tileOf = (v) => clamp(Math.floor(v / TS), 0, MW - 1);
