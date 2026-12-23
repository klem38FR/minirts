// Bande-son synthétisée (WebAudio), sans fichier externe.
// Trois familles : sélection (qui ?), ordre (quoi ?), monde (où ? situé selon la caméra), plus l'ambiance.
import { G, ME, vis, terrain, tIdx, tileOf, own, foe } from './sim/state.js';
import { TREE, WATER, MW, MH } from './config.js';
import { cam } from './render/camera.js';

let c = null, master, busFx, busAmb, noise, T = 0, O = null, live = 0;
const last = {}, R = (a, b) => a + Math.random() * (b - a), pick = (a) => a[(Math.random() * a.length) | 0];
export const AU = { on: true, fx: 0.8, amb: 0.5 };

function setup(ctx) {
  c = ctx;
  master = c.createDynamicsCompressor();
  master.threshold.value = -16; master.ratio.value = 5; master.attack.value = 0.004; master.release.value = 0.18;
  master.connect(c.destination);
  busFx = c.createGain(); busAmb = c.createGain(); busFx.connect(master); busAmb.connect(master);
  noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  volumes();
}
export function volumes() { if (!c) return; busFx.gain.value = AU.on ? AU.fx * 1.1 : 0; busAmb.gain.value = AU.on ? AU.amb : 0; }
export function initAudio() {
  if (c) { if (c.state === 'suspended') c.resume(); return; }
  try { setup(new (window.AudioContext || window.webkitAudioContext)()); ambience(); } catch { c = null; }
}

// ---- briques ----
const env = (g, t, a, d, v) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(v, 0.0002), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
/** Bruit filtré : choc, souffle, frottement. */
function N(t, d, f, q, v, { f2, a = 0.002, type = 'bandpass' } = {}) {
  t += T; const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noise; s.loop = true; b.type = type; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + a + d); b.Q.value = q;
  env(g, t, a, d, v); s.connect(b); b.connect(g); g.connect(O); s.start(t, Math.random() * 1.5); s.stop(t + a + d + 0.03);
}
/** Oscillateur à hauteur glissante. */
function P(t, d, f, f2, v, { type = 'sine', a = 0.003 } = {}) {
  t += T; const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d);
  env(g, t, a, d, v); o.connect(g); g.connect(O); o.start(t); o.stop(t + a + d + 0.03);
}
/** Métal : partiels inharmoniques. */
function M(t, f, d, v, parts = [1, 2.76, 5.4, 8.93]) { parts.forEach((p, i) => P(t, d / (1 + i * 0.7), f * p * R(0.995, 1.005), 0, v / (1 + i * 0.8))); }
const VOW = { a: [750, 1250, 2600], e: [480, 1800, 2500], i: [290, 2200, 3000], o: [440, 850, 2500], u: [300, 750, 2300], eu: [400, 1450, 2350], m: [230, 900, 2100] };
/** Voix : impulsions glottiques à travers trois formants, avec un filet de souffle. */
function V(t, d, p0, p1, v1, v2, v, breath = 0.12) {
  t += T; const o = c.createOscillator(), n = c.createBufferSource(), ng = c.createGain(), g = c.createGain(), k = R(0.95, 1.06);
  o.type = 'sawtooth'; o.frequency.setValueAtTime(p0 * k, t); o.frequency.linearRampToValueAtTime(p1 * k, t + d);
  n.buffer = noise; n.loop = true; ng.gain.value = breath; n.connect(ng);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.03); g.gain.setValueAtTime(v, t + d * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  VOW[v1].forEach((f, i) => { const b = c.createBiquadFilter(), h = c.createGain(); b.type = 'bandpass'; b.Q.value = 7 + i * 3; b.frequency.setValueAtTime(f, t); b.frequency.linearRampToValueAtTime(VOW[v2][i], t + d * 0.7); h.gain.value = [2.2, 1.3, 0.6][i]; o.connect(b); ng.connect(b); b.connect(h); h.connect(g); });
  g.connect(O); o.start(t); n.start(t, Math.random()); o.stop(t + d + 0.02); n.stop(t + d + 0.02);
}
// ---- matières et gestes ----
const pickaxe = (t, v = 1) => { M(t, R(1500, 1900), 0.16, 0.10 * v); N(t, 0.05, 3200, 1.2, 0.35 * v); N(t + 0.02, 0.16, 700, 0.8, 0.22 * v); N(t + R(0.09, 0.14), 0.05, 2400, 3, 0.07 * v); };
const axe = (t, v = 1) => { N(t, 0.03, 1900, 1, 0.5 * v); P(t, 0.10, 210, 95, 0.42 * v); N(t + 0.015, 0.09, 520, 2.5, 0.4 * v); N(t + R(0.10, 0.18), 0.04, 1500, 4, 0.06 * v); };
const saw = (t, v = 1, up = true) => { for (let i = 0; i < 9; i++) N(t + i * 0.024, 0.018, (up ? 1700 : 2300) + i * (up ? 110 : -90), 3.5, 0.17 * v * Math.sin(((i + 1) / 10) * Math.PI)); };
const hammer = (t, v = 1) => { P(t, 0.07, 320, 150, 0.3 * v); N(t, 0.025, 1300, 1.5, 0.4 * v); N(t + 0.01, 0.05, 800, 6, 0.2 * v); };
const anvil = (t, v = 1) => { M(t, R(1040, 1090), 0.55, 0.12 * v, [1, 2.32, 4.25, 6.63]); N(t, 0.012, 5200, 1, 0.3 * v); };
const coin = (t, v = 1) => M(t, R(2900, 4300), 0.11, 0.05 * v, [1, 1.52, 2.4]);
const mail = (t, v = 1) => { for (let i = 0; i < 6; i++) N(t + i * R(0.012, 0.03), 0.02, R(4500, 7800), 7, 0.10 * v); };
const cloth = (t, v = 1) => N(t, 0.11, 1400, 0.6, 0.07 * v, { a: 0.03, f2: 2600 });
const boot = (t, v = 1) => { N(t, 0.05, 260, 1, 0.34 * v, { type: 'lowpass' }); N(t + 0.02, 0.05, 2100, 0.7, 0.05 * v); };
const hoof = (t, v = 1) => { P(t, 0.05, R(170, 210), 70, 0.4 * v); N(t, 0.03, 900, 2, 0.22 * v); };
const creak = (t, v = 1, d = 0.32) => { const n = 13; for (let i = 0; i < n; i++) N(t + (i / n) ** 0.85 * d, 0.012, 480 + 330 * Math.sin((i / n) * 3), 9, 0.7 * v); };
const ratchet = (t, v = 1, n = 5) => { for (let i = 0; i < n; i++) { N(t + i * 0.055, 0.012, 2500, 4, 0.22 * v); P(t + i * 0.055, 0.02, 640, 500, 0.06 * v, { type: 'square' }); } };
const draw = (t, v = 1) => { N(t, 0.24, 2600, 5, 0.13 * v, { a: 0.05, f2: 6800 }); M(t + 0.2, 2350, 0.42, 0.045 * v); };
const clash = (t, v = 1) => { M(t, R(1700, 2700), 0.24, 0.085 * v, [1, 1.83, 2.94, 4.4]); N(t, 0.03, 5200, 0.8, 0.32 * v); };
const twang = (t, v = 1) => { P(t, 0.17, 165, 118, 0.26 * v, { type: 'triangle' }); N(t, 0.02, 2400, 1, 0.24 * v); N(t + 0.02, 0.22, 3400, 1.6, 0.08 * v, { f2: 1200, a: 0.02 }); };
const bend = (t, v = 1) => { for (let i = 0; i < 8; i++) N(t + i * 0.034, 0.014, 850 + i * 60, 11, 0.13 * v); };
const quiver = (t, v = 1) => { for (let i = 0; i < 4; i++) N(t + i * 0.03, 0.02, R(2300, 3400), 6, 0.12 * v); };
const horn = (t, f, d, v = 1) => { P(t, d, f, f * 1.004, 0.10 * v, { type: 'sawtooth', a: 0.05 }); P(t, d, f * 1.5, 0, 0.035 * v, { a: 0.06 }); P(t, d, f / 2, 0, 0.08 * v, { type: 'triangle', a: 0.05 }); };
const drum = (t, v = 1) => { P(t, 0.16, 130, 58, 0.55 * v); N(t, 0.03, 700, 0.8, 0.16 * v); };
const bell = (t, f, v = 1, d = 1.5) => M(t, f, d, 0.09 * v, [0.5, 1, 1.19, 1.5, 2, 2.74]);
const pluck = (t, f, v = 1) => { P(t, 0.34, f, 0, 0.13 * v, { type: 'triangle' }); P(t, 0.13, f * 2, 0, 0.05 * v); };
const snort = (t, v = 1) => { for (let i = 0; i < 9; i++) N(t + i * 0.028, 0.02, 520, 1.2, 0.26 * v * (1 - i / 11)); N(t, 0.24, 1300, 0.6, 0.10 * v, { a: 0.03 }); };
const neigh = (t, v = 1) => { for (let i = 0; i < 13; i++) { const k = i / 12, f = 1150 - 620 * k + (i % 2 ? 100 : -100); P(t + i * 0.05, 0.05, f, f * 0.93, 0.085 * v * (1 - k * 0.5), { type: 'sawtooth', a: 0.01 }); } N(t, 0.6, 2100, 0.7, 0.05 * v, { a: 0.05 }); snort(t + 0.66, v * 0.6); };
const hen = (t, v = 1) => { for (let i = 0; i < pick([2, 3, 4]); i++) { const s = t + i * R(0.15, 0.21); P(s, 0.05, R(620, 760), 480, 0.09 * v, { type: 'sawtooth', a: 0.008 }); N(s, 0.03, 1900, 3, 0.05 * v); } };
const wheat = (t, v = 1) => { for (let i = 0; i < 4; i++) N(t + i * 0.07, 0.12, R(3800, 6000), 0.8, 0.055 * v, { a: 0.04 }); };
const fire = (t, v = 1) => { N(t, 0.35, 380, 0.5, 0.09 * v, { a: 0.08 }); for (let i = 0; i < 4; i++) N(t + R(0, 0.35), 0.01, R(1500, 4200), 3, R(0.05, 0.2) * v); };
const bellows = (t, v = 1) => N(t, 0.38, 420, 0.7, 0.15 * v, { a: 0.14, f2: 880 });
const parchment = (t, v = 1) => { for (let i = 0; i < 7; i++) N(t + i * R(0.02, 0.04), 0.03, R(2600, 5200), 1.4, 0.10 * v, { a: 0.006 }); };
const quill = (t, v = 1) => { for (let i = 0; i < 6; i++) N(t + i * 0.055, 0.03, 4300 + (i % 2) * 900, 5, 0.085 * v, { a: 0.012 }); };
const wood = (t, v = 1) => { P(t, 0.08, R(230, 290), 160, 0.24 * v); N(t, 0.03, 950, 4, 0.24 * v); };
const breath = (t, v = 1, inn = false) => N(t, 0.24, inn ? 1500 : 950, 1.1, 0.10 * v, { a: 0.08, f2: inn ? 2300 : 600 });
const VP = { worker: 128, soldier: 102, archer: 150, knight: 88, catapult: 112 };
const say = (t, k, a, b, d, bend_ = 1, v = 0.2) => V(t, d, (VP[k] || 115), (VP[k] || 115) * bend_, a, b, v);

// ---- répertoire ----
/** Sélection : la signature de chaque unité et de chaque bâtiment. */
const SEL = {
  worker: () => { pick([() => say(0, 'worker', 'm', 'eu', 0.2, 1.3), () => say(0, 'worker', 'u', 'i', 0.22, 1.2), () => { say(0, 'worker', 'e', 'e', 0.12, 1.1); say(0.15, 'worker', 'o', 'o', 0.13, 0.9); }])(); cloth(0.03); wood(0.17, 0.35); },
  soldier: () => { boot(0, 0.7); wood(0.02, 0.7); mail(0.05); pick([() => say(0.1, 'soldier', 'o', 'a', 0.2, 0.86), () => say(0.1, 'soldier', 'e', 'a', 0.17, 1.12)])(); },
  archer: () => { quiver(0); bend(0.08); pick([() => say(0.06, 'archer', 'm', 'm', 0.17, 1.2, 0.15), () => say(0.06, 'archer', 'u', 'i', 0.18, 1.25, 0.16)])(); },
  knight: () => { snort(0); hoof(0.12, 0.6); hoof(0.24, 0.5); mail(0.2, 1.2); if (Math.random() < 0.45) say(0.3, 'knight', 'a', 'o', 0.22, 0.85, 0.16); },
  catapult: () => { creak(0); ratchet(0.26, 0.8, 4); },
  hall: () => { bell(0, 392); bell(0.32, 523, 0.7); },
  farm: () => { hen(0); wheat(0.2); },
  barracks: () => { clash(0, 0.7); drum(0.1); drum(0.24, 0.7); clash(0.3, 0.5); },
  depot: () => { wood(0); wood(0.1, 0.7); for (let i = 0; i < 6; i++) coin(0.16 + i * R(0.03, 0.05)); },
  tower: () => { horn(0, 196, 0.34, 0.8); N(0.1, 0.6, 700, 0.6, 0.05, { a: 0.2 }); },
  forge: () => { bellows(0); anvil(0.2); anvil(0.4, 0.55); fire(0.3, 0.7); },
  workshop: () => { saw(0); saw(0.24, 1, false); hammer(0.5); hammer(0.64, 0.8); },
  mine: () => { pickaxe(0); pickaxe(0.26, 0.4); pickaxe(0.42, 0.18); },
  site: () => { hammer(0); hammer(0.14, 0.8); creak(0.22, 0.6, 0.2); },
  army: () => { drum(0); drum(0.17, 0.6); drum(0.26, 0.8); mail(0.05, 1.3); for (let i = 0; i < 4; i++) boot(0.1 + i * 0.09, 0.7); },
  crowd: () => { for (let i = 0; i < 3; i++) say(i * 0.06, pick(['worker', 'archer']), pick(['e', 'o', 'a']), 'eu', 0.18, R(0.9, 1.25), 0.10); cloth(0); cloth(0.1); },
};
/** Ordres : ce qui a été demandé, dans la voix et l'équipement de l'unité. */
const ORD = {
  move: (k) => (k === 'knight' ? (say(0, k, 'u', 'eu', 0.16, 1.2, 0.17), [0.1, 0.19, 0.25, 0.4, 0.49, 0.55].forEach((t) => hoof(t, 0.7))) : k === 'catapult' ? (creak(0, 0.8, 0.45), N(0, 0.5, 130, 0.8, 0.3, { a: 0.1, type: 'lowpass' })) : (say(0, k, pick(['u', 'o']), pick(['i', 'e', 'a']), 0.17, R(0.95, 1.2)), [0.12, 0.25, 0.38].forEach((t, i) => boot(t, 0.8 - i * 0.2)), k === 'soldier' ? mail(0.16, 0.8) : cloth(0.12))),
  attack: (k) => (k === 'archer' ? (bend(0), say(0.05, k, 'a', 'e', 0.18, 1.3, 0.22), quiver(0.2, 0.6)) : k === 'knight' ? (neigh(0, 0.9), draw(0.1)) : k === 'catapult' ? (ratchet(0, 1, 7), creak(0.3)) : k === 'worker' ? (say(0, k, 'e', 'a', 0.24, 1.35, 0.24), N(0.12, 0.14, 900, 1, 0.14, { f2: 2400, a: 0.04 })) : (draw(0), say(0.12, k, 'a', 'a', 0.3, 1.35, 0.27))),
  gold: () => { say(0, 'worker', 'o', 'i', 0.15, 1.15, 0.14); pickaxe(0.12); pickaxe(0.38, 0.75); },
  wood: () => { say(0, 'worker', 'o', 'a', 0.14, 1.05, 0.13); axe(0.1); saw(0.3, 0.9); saw(0.53, 0.9, false); },
  build: () => { hammer(0); hammer(0.15); hammer(0.3, 1.1); saw(0.44, 0.6); },
  ret: () => { cloth(0, 1.5); breath(0.05, 1.2); [0.12, 0.17, 0.24].forEach((t) => coin(t, 0.7)); },
  stop: () => { P(0, 0.13, 1750, 1150, 0.09); boot(0.12); boot(0.17, 0.5); },
  hold: (k) => { wood(0, 1.3); P(0, 0.14, 140, 75, 0.4); mail(0.05); if (k && k !== 'catapult') say(0.1, k, 'o', 'o', 0.15, 0.85); },
  rally: () => { horn(0, 262, 0.17); horn(0.2, 392, 0.36); },
  study: () => { quill(0); parchment(0.32); anvil(0.45, 0.4); },
  train: (k) => { [0, 0.05, 0.1].forEach((t) => coin(t)); T += 0.16; SEL[k]?.(); T -= 0.16; },
};
const UI = {
  sel: () => cloth(0, 1.5), aim: () => { bend(0, 0.8); P(0.2, 0.05, 900, 0, 0.04); }, plan: () => { parchment(0); wood(0.2, 0.5); }, undo: () => { pluck(0, 330, 0.8); pluck(0.09, 247, 0.8); }, err: () => { wood(0, 1.2); wood(0.11, 1.2); },
  group: () => { drum(0, 0.6); drum(0.09, 0.6); }, pause: () => { bell(0, 440, 0.6, 0.6); }, resume: () => { bell(0, 587, 0.6, 0.6); }, join: () => { horn(0, 330, 0.14, 0.8); horn(0.17, 440, 0.26, 0.8); }, leave: () => { horn(0, 330, 0.14, 0.7); horn(0.17, 247, 0.3, 0.7); },
  alert: () => { horn(0, 220, 0.2, 1.5); horn(0.24, 220, 0.2, 1.5); horn(0.48, 294, 0.42, 1.5); }, eye: () => N(0, 0.35, 500, 0.7, 0.10, { a: 0.12, f2: 1500 }),
  win: () => { [262, 330, 392, 523].forEach((f, i) => { horn(i * 0.19, f, i === 3 ? 0.9 : 0.17, 1.2); drum(i * 0.19, 0.7); }); [0.8, 1.15, 1.5].forEach((t) => bell(t, 523, 0.8)); },
  lose: () => { [220, 208, 175, 147].forEach((f, i) => horn(i * 0.34, f, i === 3 ? 1.1 : 0.3)); bell(1.1, 130, 1.4, 2.6); },
};
/** Monde : [recette, écart minimal entre deux, portée relative, entendu seulement de près]. */
const effort = () => say(0, 'worker', 'a', 'eu', 0.13, 0.75, 0.12);
const W = {
  chop: [() => { axe(0); if (Math.random() < 0.3) effort(); if (Math.random() < 0.25) breath(0.3, 1); }, 0.04, 1], hammer: [() => hammer(0), 0.04, 1], pick: [() => pickaxe(0, 0.8), 0.07, 1],
  saw: [() => { saw(0); saw(0.24, 1, false); }, 0.3, 1], anvil: [() => { anvil(0); if (Math.random() < 0.4) anvil(0.16, 0.35); }, 0.12, 1.2], bellows: [() => { bellows(0); fire(0.1); }, 0.5, 0.8], drill: [() => pick([() => { drum(0, 0.6); boot(0.2); boot(0.4); }, () => clash(0, 0.6), () => say(0, 'soldier', 'a', 'a', 0.2, 1.15, 0.2)])(), 0.3, 1], coinage: [() => { coin(0); coin(0.07); quill(0.12, 0.6); }, 0.3, 0.8],
  hen: [() => hen(0), 0.6, 0.7], fire: [() => fire(0, 1.4), 0.1, 1.2],
  step: [() => { boot(0, 2.2); if (Math.random() < 0.10) breath(0.05, 1.3); }, 0.045, 0.45, 1], hoof: [() => { hoof(0, 0.7); hoof(0.08, 0.5); if (Math.random() < 0.05) snort(0.1, 0.7); }, 0.05, 0.8, 1], roll: [() => { creak(0, 0.5, 0.25); N(0, 0.3, 120, 0.8, 0.22, { type: 'lowpass', a: 0.08 }); }, 0.2, 0.9, 1],
  arrow: [() => twang(0), 0.035, 1], throw: [() => { creak(0, 1, 0.1); wood(0.08, 1.5); P(0.08, 0.2, 120, 50, 0.5); N(0.12, 0.35, 700, 0.7, 0.16, { f2: 260, a: 0.05 }); }, 0.1, 1.4],
  boom: [() => { P(0, 0.42, 95, 32, 0.8); N(0, 0.28, 420, 0.6, 0.6, { type: 'lowpass' }); for (let i = 0; i < 6; i++) N(R(0.08, 0.5), 0.03, R(700, 2100), 3, 0.14); }, 0.08, 1.6],
  collapse: [() => { P(0, 0.9, 85, 28, 0.8); N(0, 1.1, 320, 0.5, 0.6, { type: 'lowpass', a: 0.05 }); for (let i = 0; i < 14; i++) pick([wood, (t) => N(t, 0.04, R(500, 1800), 2, 0.3)])(R(0, 0.95), R(0.4, 1.1)); }, 0.2, 1.8],
  hit: [() => { clash(0, R(0.6, 1)); if (Math.random() < 0.3) say(0.03, 'soldier', 'eu', 'eu', 0.11, 0.8, 0.14); }, 0.05, 1], hitK: [() => { wood(0, 1.2); clash(0.02, 0.9); hoof(0.1, 0.6); }, 0.06, 1.1], hitW: [() => { N(0, 0.06, 380, 1, 0.4); effort(); }, 0.06, 0.9], hitB: [() => { wood(0, 1.2); N(0.01, 0.1, 600, 1, 0.3); }, 0.06, 1],
  die: [() => { say(0, pick(['soldier', 'worker', 'archer']), 'a', 'u', 0.42, 0.6, 0.24); N(0.4, 0.09, 220, 1, 0.5, { type: 'lowpass' }); mail(0.42, 0.8); }, 0.08, 1.1], dieK: [() => { neigh(0, 1.2); P(0.6, 0.2, 90, 40, 0.7); mail(0.62, 1.5); }, 0.2, 1.3],
  dropG: [() => { for (let i = 0; i < 5; i++) coin(i * R(0.025, 0.05), 1.2); }, 0.08, 0.9], dropW: [() => { wood(0); wood(0.07, 0.8); wood(0.15, 0.6); }, 0.08, 0.9],
  built: [() => { hammer(0); hammer(0.13); [0.3, 0.42, 0.54].forEach((t, i) => pluck(t, [392, 494, 587][i])); }, 0.1, 9], study: [() => { anvil(0, 0.8); [0.2, 0.32, 0.44, 0.56].forEach((t, i) => pluck(t, [440, 554, 659, 880][i])); }, 0.1, 9],
};
for (const k of ['worker', 'soldier', 'archer', 'knight', 'catapult']) W['ready.' + k] = [() => { pluck(0, 523, 0.7); pluck(0.08, 659, 0.7); T += 0.16; SEL[k](); T -= 0.16; }, 0.08, 9];
export const REPERTOIRE = { SEL, ORD, UI, W };

// ---- lecture ----
function play(f, arg, node, gap, id) {
  if (!c || !AU.on || !AU.fx || c.state !== 'running') return;
  const now = c.currentTime;
  if (last[id] != null && now - last[id] < gap) return;
  if (live > 26 && !node) return;
  last[id] = now; live++; setTimeout(() => live--, 420);
  O = node || busFx; T = now + 0.004;
  try { f(arg); } catch { /* un son raté ne doit jamais arrêter le jeu */ }
}
export function sfx(name, kind) {
  if (name.startsWith('o.')) { const f = ORD[name.slice(2)]; if (f) play(f, kind, null, 0.09, 'ordre'); return; }
  if (UI[name]) play(UI[name], kind, null, 0.06, name);
}
/** Son de sélection : une unité, une troupe ou un bâtiment. */
export function selectSound(sel) {
  if (!sel.length) return;
  const e = sel[0], m = sel.filter((x) => !x.isB && x.kind !== 'worker');
  const k = e.isB ? (e.done || e.kind === 'mine' ? e.kind : 'site') : sel.length === 1 ? e.kind : m.length > 3 ? 'army' : m.length ? m[0].kind : 'crowd';
  play(SEL[k], null, null, 0.08, 'sel');
}
/** Son situé : volume, filtrage et panoramique dépendent de la caméra. Rien n'est audible à travers le brouillard. */
export function world(name, px, py, team = ME) {
  const w = W[name];
  if (!w || !c || c.state !== 'running' || !G || (team !== ME && !G.reveal && !vis[tIdx(tileOf(px), tileOf(py))])) return;
  const dx = px / 16 - cam.cx, dz = py / 16 - cam.cz, d = Math.hypot(dx, dz), R0 = (cam.view * 0.55 + 7) * Math.min(w[2], 2), close = w[3] ? Math.max(0, 1 - cam.view / 24) : 1;
  let g = w[2] >= 9 ? 0.75 : (1 / (1 + (d / R0) ** 2 * 1.6)) * close * (0.55 + 0.45 * Math.min(1, 26 / cam.view));
  if (g < 0.035 || (live > 20 && g < 0.25)) return;
  const n = c.createGain(), l = c.createBiquadFilter(), p = c.createStereoPanner();
  n.gain.value = g; l.type = 'lowpass'; l.frequency.value = Math.max(900, 15000 / (1 + (d / R0) * 2.2)); p.pan.value = Math.max(-0.85, Math.min(0.85, (dx * cam.right[0] + dz * cam.right[2]) / (cam.view * 0.75 + 4)));
  n.connect(l); l.connect(p); p.connect(busFx);
  play(w[0], null, n, w[1], name);
  setTimeout(() => p.disconnect(), 3500);
}

// ---- ambiance continue et vie du village ----
const loops = {};
function ambience() {
  const mk = (id, f, q, type = 'bandpass') => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise; s.loop = true; s.playbackRate.value = R(0.7, 0.95); b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(busAmb); s.start(0, Math.random()); loops[id] = { g, b }; };
  mk('wind', 320, 0.7); mk('leaves', 3400, 0.6); mk('water', 820, 1.1);
}
let sceneT = 0, birdT = 2;
export function scene(dt) {
  if (!c || c.state !== 'running' || !G) return;
  if ((birdT -= dt) <= 0) {
    birdT = R(1.2, 5);
    if (cam.view < 34 && AU.on && !G.paused && !G.wait) { O = c.createStereoPanner(); O.pan.value = R(-0.9, 0.9); O.connect(busAmb); T = c.currentTime; const f = R(2300, 4300), v = 0.10 * (1 - cam.view / 40); if (Math.random() < 0.15) for (let i = 0; i < 2; i++) N(i * 0.3, 0.17, 1100, 4, v * 3, { a: 0.03, f2: 800 }); else for (let i = 0; i < pick([2, 3, 5, 6]); i++) P(i * R(0.09, 0.15), 0.06, f * R(0.9, 1.15), f * R(0.8, 1.3), v, { a: 0.012 }); const o = O; setTimeout(() => o.disconnect(), 2500); }
  }
  if ((sceneT -= dt) > 0) return;
  sceneT = 0.24;
  // Milieu autour du point regardé
  let tr = 0, wa = 0; const cx = (cam.cx / 2) | 0, cy = (cam.cz / 2) | 0, r = Math.max(3, Math.min(9, (cam.view / 4) | 0));
  for (let y = -r; y <= r; y += 2) for (let x = -r; x <= r; x += 2) { const X = cx + x, Y = cy + y; if (X < 0 || Y < 0 || X >= MW || Y >= MH) continue; const k = terrain[Y * MW + X]; if (k === TREE) tr++; else if (k === WATER) wa++; }
  const n = (r + 1) ** 2, high = Math.min(1, cam.view / 45), t = c.currentTime, q = G.paused || G.wait ? 0.3 : 1, set = (id, v, f) => { loops[id].g.gain.setTargetAtTime(v * q, t, 0.8); if (f) loops[id].b.frequency.setTargetAtTime(f, t, 1.2); };
  set('wind', 0.05 + 0.13 * high, 260 + 160 * Math.sin(t * 0.21) + 90 * Math.sin(t * 0.57)); set('leaves', Math.min(0.10, (tr / n) * 0.16) * (1 - high * 0.6) * (0.8 + 0.2 * Math.sin(t * 0.4))); set('water', Math.min(0.13, (wa / n) * 0.3) * (1 - high * 0.5), 760 + 160 * Math.sin(t * 0.9));
  if (G.state !== 'play' || G.paused || G.wait) return;
  // Travail en cours : la forge sonne, l'atelier scie, les mineurs piochent, les bâtiments en feu crépitent
  for (const e of G.ents) {
    if (e.dead) continue;
    const z = Math.random();
    if (!e.isB) { if (e.inside && own(e) && z < 0.4) world('pick', e.order.mine?.x ?? e.x, e.order.mine?.y ?? e.y); continue; }
    if (e.kind === 'mine' || !e.done || (foe(e) && !vis[tIdx(tileOf(e.x), tileOf(e.y))])) continue;
    if (e.hp < e.maxhp * 0.5 && z < 0.5) world('fire', e.x, e.y, e.team);
    if (e.kind === 'farm') { if (z < 0.02) world('hen', e.x, e.y, e.team); continue; }
    if (!e.queue.length || z > 0.42) continue;
    const s = { forge: z < 0.3 ? 'anvil' : 'bellows', workshop: z < 0.2 ? 'saw' : 'hammer', barracks: 'drill', hall: 'coinage', depot: 'coinage' }[e.kind];
    if (s) world(s, e.x, e.y, e.team);
  }
}
/** Rendu hors ligne d'une recette, pour les contrôles. */
export async function probe(f, arg, sec = 3) {
  const keep = [c, master, busFx, busAmb, noise], off = new OfflineAudioContext(1, 44100 * sec, 44100);
  setup(off); busFx.gain.value = 1; O = busFx; T = 0.01; f(arg);
  const buf = await off.startRendering(); [c, master, busFx, busAmb, noise] = keep;
  const d = buf.getChannelData(0); let pk = 0, e = 0, end = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (!(a <= 4)) return { bad: true }; if (a > pk) pk = a; e += a * a; if (a > 0.004) end = i; }
  return { pk: +pk.toFixed(3), rms: +Math.sqrt(e / d.length).toFixed(4), len: +(end / 44100).toFixed(2) };
}
