// Sons synthétisés (WebAudio), sans fichier externe.
// Trois occasions de faire du bruit : une sélection, un ordre au clic droit, l'alerte d'attaque.
// S’y ajoute le souffle d’une conversion en cours. Tout le reste est laissé à la musique (music.js).
import { startMusic, musicBus } from './music.js';

let c = null, master, busFx, noise, T = 0, O = null, live = 0;
const last = {}, R = (a, b) => a + Math.random() * (b - a), pick = (a) => a[(Math.random() * a.length) | 0];
export const AU = { on: true, fx: 0.7, mus: 0.55 };

function setup(ctx) {
  c = ctx;
  master = c.createDynamicsCompressor();
  master.threshold.value = -16; master.ratio.value = 5; master.attack.value = 0.004; master.release.value = 0.18;
  master.connect(c.destination);
  busFx = c.createGain(); busFx.connect(master);
  noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function volumes() { if (!c) return; busFx.gain.value = AU.on ? AU.fx * 1.1 : 0; const m = musicBus(); if (m) m.gain.setTargetAtTime(AU.on ? AU.mus : 0, c.currentTime, 0.15); }
export function initAudio() {
  if (c) { if (c.state === 'suspended') c.resume(); return; }
  try { setup(new (window.AudioContext || window.webkitAudioContext)()); startMusic(c, c.destination); volumes(); } catch { c = null; }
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
const chant = (t, notes, d, v = 0.12) => notes.forEach((f, i) => { V(t + i * d * 0.8, d, f, f, i % 2 ? 'o' : 'a', 'o', v, 0.05); V(t + i * d * 0.8, d, f * 1.5, f * 1.5, 'u', 'o', v * 0.45, 0.05); });
/** Incantation du moine : « wo », « lo » alternés, à deux voix graves portées par un souffle. Monte d'un degré à chaque syllabe. */
const CHANT = [110, 123.5, 130.8, 146.8, 130.8, 146.8, 164.8, 196];
const incant = (t, k = 1) => {
  const f = CHANT[(k - 1) % 8], wo = k % 2 === 1, d = k === 8 ? 0.8 : 0.46, a = wo ? 'u' : 'e', p = wo ? f * 0.92 : f * 1.05;
  V(t, d, p, f, a, 'o', 0.95, 0.06); V(t + 0.012, d, p * 1.5, f * 1.5, a, 'o', 0.55, 0.05); V(t + 0.02, d, p * 0.5, f * 0.5, a, 'o', 0.6, 0.04);
  N(t, d * 0.7, 380 + k * 60, 0.9, 0.55, { a: 0.12, f2: 1500 + k * 180 }); P(t, 0.16, 120, 52, 0.7);
  if (k === 8) bell(t, 392, 2.2, 2);
};
const VP = { militia: 122, airship: 135, monk: 104, worker: 128, soldier: 102, archer: 150, knight: 88, catapult: 112 };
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
  militia: () => { boot(0, 0.8); wood(0.03, 0.8); say(0.08, 'militia', pick(['o', 'a']), 'eu', 0.17, 1.15); },
  airship: () => { fire(0, 1.6); N(0, 0.55, 300, 0.7, 0.20, { a: 0.14, f2: 700 }); creak(0.2, 0.7, 0.3); cloth(0.35, 1.6); },
  bridge: () => { wood(0); wood(0.12, 0.8); N(0.1, 0.7, 700, 0.9, 0.12, { a: 0.2, f2: 420 }); },
  monk: () => { cloth(0); chant(0.04, [110, 123.5], 0.34); bell(0.1, 784, 0.25, 0.9); },
  church: () => { bell(0, 262, 1.1, 2.2); bell(0.55, 330, 0.8, 1.8); chant(0.3, [131, 147, 131], 0.42, 0.07); },
  academy: () => { parchment(0, 1.2); quill(0.24); pluck(0.5, 587, 0.6); pluck(0.6, 880, 0.5); },
  mine: () => { pickaxe(0); pickaxe(0.26, 0.4); pickaxe(0.42, 0.18); },
  site: () => { hammer(0); hammer(0.14, 0.8); creak(0.22, 0.6, 0.2); },
  army: () => { drum(0); drum(0.17, 0.6); drum(0.26, 0.8); mail(0.05, 1.3); for (let i = 0; i < 4; i++) boot(0.1 + i * 0.09, 0.7); },
  crowd: () => { for (let i = 0; i < 3; i++) say(i * 0.06, pick(['worker', 'archer']), pick(['e', 'o', 'a']), 'eu', 0.18, R(0.9, 1.25), 0.10); cloth(0); cloth(0.1); },
};
/** Ordres : ce qui a été demandé, dans la voix et l'équipement de l'unité. */
const ORD = {
  move: (k) => (k === 'airship' ? (cloth(0, 2), cloth(0.22, 2), fire(0.05, 1.4), creak(0.3, 0.6, 0.25)) : k === 'monk' ? (say(0, k, 'o', 'a', 0.2, 1.05, 0.15), [0.14, 0.32].forEach((t) => boot(t, 0.4)), cloth(0.1)) : k === 'knight' ? (say(0, k, 'u', 'eu', 0.16, 1.2, 0.17), [0.1, 0.19, 0.25, 0.4, 0.49, 0.55].forEach((t) => hoof(t, 0.7))) : k === 'catapult' ? (creak(0, 0.8, 0.45), N(0, 0.5, 130, 0.8, 0.3, { a: 0.1, type: 'lowpass' })) : (say(0, k, pick(['u', 'o']), pick(['i', 'e', 'a']), 0.17, R(0.95, 1.2)), [0.12, 0.25, 0.38].forEach((t, i) => boot(t, 0.8 - i * 0.2)), k === 'soldier' ? mail(0.16, 0.8) : cloth(0.12))),
  heal: () => { chant(0, [147, 165, 196], 0.24, 0.13); bell(0.35, 1047, 0.3, 0.9); },
  convert: () => { chant(0, [98, 104, 98], 0.36, 0.17); bell(0.1, 196, 0.8, 1.8); N(0.2, 0.9, 900, 3, 0.05, { a: 0.4, f2: 2600 }); },
  attack: (k) => (k === 'monk' ? chant(0, [131, 147], 0.3, 0.14) : k === 'archer' ? (bend(0), say(0.05, k, 'a', 'e', 0.18, 1.3, 0.22), quiver(0.2, 0.6)) : k === 'knight' ? (neigh(0, 0.9), draw(0.1)) : k === 'catapult' ? (ratchet(0, 1, 7), creak(0.3)) : k === 'worker' ? (say(0, k, 'e', 'a', 0.24, 1.35, 0.24), N(0.12, 0.14, 900, 1, 0.14, { f2: 2400, a: 0.04 })) : (draw(0), say(0.12, k, 'a', 'a', 0.3, 1.35, 0.27))),
  gold: () => { say(0, 'worker', 'o', 'i', 0.15, 1.15, 0.14); pickaxe(0.12); pickaxe(0.38, 0.75); },
  wood: () => { say(0, 'worker', 'o', 'a', 0.14, 1.05, 0.13); axe(0.1); saw(0.3, 0.9); saw(0.53, 0.9, false); },
  build: () => { hammer(0); hammer(0.15); hammer(0.3, 1.1); saw(0.44, 0.6); },
  ret: () => { cloth(0, 1.5); breath(0.05, 1.2); [0.12, 0.17, 0.24].forEach((t) => coin(t, 0.7)); },
  rally: () => { horn(0, 262, 0.17); horn(0.2, 392, 0.36); },
};
/** Alerte : sonnée de cor, trois notes montantes. */
const ALERT = () => { horn(0, 220, 0.2, 1.5); horn(0.24, 220, 0.2, 1.5); horn(0.48, 294, 0.42, 1.5); };
export const REPERTOIRE = { SEL, ORD, UI: { alert: ALERT, conv1: () => incant(0, 1), conv2: () => incant(0, 2), conv8: () => incant(0, 8) } };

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
/** Conversion en cours : entendue par les deux joueurs, où qu'ils regardent. La musique s'efface un instant. */
export function hear(name, k) {
  if (name !== 'conv') return;
  play(() => incant(0, k), null, busFx, 0.05, 'conv');
  const m = musicBus();
  if (m && AU.on && AU.fx) { const t = c.currentTime; m.gain.cancelScheduledValues(t); m.gain.setTargetAtTime(AU.mus * 0.3, t, 0.06); m.gain.setTargetAtTime(AU.mus, t + 0.75, 0.4); }
}
export function sfx(name, kind) {
  if (name === 'alert') play(ALERT, null, null, 0.5, 'alert');
  else if (name.startsWith('o.') && ORD[name.slice(2)]) play(ORD[name.slice(2)], kind, null, 0.09, 'ordre');
}
/** Son de sélection : une unité, une troupe ou un bâtiment. */
export function selectSound(sel) {
  if (!sel.length) return;
  const e = sel[0], m = sel.filter((x) => !x.isB && x.kind !== 'worker' && x.kind !== 'monk' && x.kind !== 'airship');
  const k = e.isB ? (e.done || e.kind === 'mine' ? e.kind : 'site') : sel.length === 1 ? e.kind : m.length > 3 ? 'army' : m.length ? m[0].kind : sel.every((x) => x.kind === 'monk') ? 'monk' : 'crowd';
  play(SEL[k], null, null, 0.08, 'sel');
}
/** Rendu hors ligne d'une recette, pour les contrôles. */
export async function probe(f, arg, sec = 3) {
  const keep = [c, master, busFx, noise], off = new OfflineAudioContext(1, 44100 * sec, 44100);
  setup(off); busFx.gain.value = 1; O = busFx; T = 0.01; f(arg);
  const buf = await off.startRendering(); [c, master, busFx, noise] = keep;
  const d = buf.getChannelData(0); let pk = 0, e = 0, end = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (!(a <= 4)) return { bad: true }; if (a > pk) pk = a; e += a * a; if (a > 0.004) end = i; }
  return { pk: +pk.toFixed(3), rms: +Math.sqrt(e / d.length).toFixed(4), len: +(end / 44100).toFixed(2) };
}
