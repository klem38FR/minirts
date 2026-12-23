// Musique originale, jouée en direct par des instruments de synthèse : luth, flûte, vielle, bourdon, cors, tambours.
// Mode de ré, mesure à 6/8. La partition est fixe ; seules l'orchestration et la cadence suivent l'intensité (0 paix, 1 bataille).
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const lerp = (a, b, k) => a + (b - a) * k;

// ---- partition ---- une ligne par mesure : accord (basse, notes) et mélodie [note MIDI, durée en croches] ; 0 = silence
const DM = [38, 57, 62, 65], C_ = [36, 55, 60, 64], AM = [33, 57, 60, 64], F_ = [41, 57, 60, 65], G_ = [43, 55, 59, 62], GM = [43, 55, 58, 62], BB = [34, 58, 62, 65], A5 = [33, 57, 61, 64];
const PART = {
  I: [[DM, []], [C_, []], [DM, []], [AM, []]],
  A: [[DM, [[69, 3], [74, 2], [72, 1]]], [C_, [[72, 2], [71, 1], [67, 3]]], [DM, [[69, 2], [65, 1], [67, 1], [69, 2]]], [AM, [[64, 4], [65, 1], [67, 1]]],
    [F_, [[69, 3], [72, 2], [69, 1]]], [C_, [[67, 2], [69, 1], [67, 1], [64, 2]]], [G_, [[67, 2], [71, 1], [69, 1], [67, 2]]], [DM, [[62, 5], [0, 1]]]],
  B: [[DM, [[69, 3], [74, 2], [72, 1]]], [C_, [[72, 2], [71, 1], [67, 3]]], [DM, [[69, 2], [65, 1], [67, 1], [69, 2]]], [AM, [[64, 4], [67, 1], [69, 1]]],
    [F_, [[72, 3], [74, 1], [76, 1], [77, 1]]], [C_, [[76, 2], [74, 1], [72, 3]]], [G_, [[71, 1], [72, 1], [74, 1], [71, 2], [69, 1]]], [DM, [[74, 5], [0, 1]]]],
  C: [[F_, [[77, 3], [76, 1], [74, 2]]], [C_, [[76, 3], [72, 3]]], [GM, [[74, 2], [72, 1], [70, 3]]], [DM, [[69, 4], [69, 1], [70, 1]]],
    [BB, [[74, 3], [70, 2], [72, 1]]], [F_, [[72, 3], [69, 3]]], [C_, [[67, 2], [69, 1], [72, 2], [67, 1]]], [DM, [[69, 5], [0, 1]]]],
  D: [[DM, [[62, 3], [69, 3]]], [C_, [[67, 4], [64, 2]]], [BB, [[65, 3], [70, 3]]], [A5, [[69, 6]]],
    [GM, [[70, 3], [67, 2], [69, 1]]], [F_, [[65, 3], [69, 3]]], [AM, [[64, 2], [67, 1], [64, 3]]], [DM, [[62, 5], [0, 1]]]],
};
// Qui porte la mélodie à chaque passage : la même phrase ne revient jamais avec la même couleur.
const FORM = [['I', ''], ['A', 'lute'], ['B', 'flute'], ['C', 'viol'], ['A', 'flute'], ['D', 'viol'], ['B', 'both'], ['C', 'flute'], ['I', ''], ['D', 'lute'], ['B', 'viol']];
const SCORE = FORM.flatMap(([p, who]) => PART[p].map(([ch, mel]) => ({ ch, mel, who })));
export const BARS = SCORE.length;

// ---- instruments ----
/** Crée l'orchestre sur un contexte audio (réel ou hors ligne). */
export function orchestra(ctx, out) {
  const bus = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain(), rv = ctx.createConvolver(), lim = ctx.createDynamicsCompressor();
  const sr = ctx.sampleRate, ir = ctx.createBuffer(2, sr * 2.6, sr);
  for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / d.length; lp += ((Math.random() * 2 - 1) - lp) * (0.75 - 0.6 * t); d[i] = lp * (1 - t) ** 2.6; } }
  rv.buffer = ir; dry.gain.value = 0.85; wet.gain.value = 0.42;
  lim.threshold.value = -14; lim.ratio.value = 4; lim.attack.value = 0.01; lim.release.value = 0.3;
  dry.connect(lim); rv.connect(wet); wet.connect(lim); lim.connect(bus); bus.connect(out);
  const noise = ctx.createBuffer(1, sr * 2, sr), nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  // Corde pincée (Karplus-Strong), calculée une fois par registre puis transposée.
  const string = (m) => {
    const f = hz(m), b = ctx.createBuffer(1, sr * 2.4, sr), d = b.getChannelData(0), N = Math.round(sr / f), r = new Float32Array(N);
    let lp = 0;
    for (let i = 0; i < N; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.55; r[i] = lp; }
    for (let i = 0, p = 0; i < d.length; i++) { const q = (p + 1) % N, v = r[p]; r[p] = (r[p] * 0.5 + r[q] * 0.5) * 0.9965; d[i] = v; p = q; }
    let pk = 0; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
    for (let i = 0; i < d.length; i++) d[i] *= Math.min(1, (d.length - i) / (sr * 0.2)) / pk;
    return { b, f0: sr / (N - 0.5) } /* le filtre avance d’un demi-échantillon par tour */;
  };
  const strings = [43, 55, 67, 79].map((m) => ({ m, ...string(m) }));
  const send = (pan, w = 1) => { const p = ctx.createStereoPanner(), s = ctx.createGain(); p.pan.value = pan; s.gain.value = w; p.connect(dry); p.connect(s); s.connect(rv); return p; };
  const CH = { lute: send(-0.35, 0.8), harp: send(0.3, 1), flute: send(0.12, 1.2), viol: send(-0.18, 1.1), pad: send(0, 1.3), low: send(0, 0.5), drum: send(0.08, 0.8), brass: send(0.22, 1.1), tamb: send(-0.4, 0.8) };
  const env = (t, a, h, r, v) => { const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, Math.max(t + a, t + h)); g.gain.setTargetAtTime(0, Math.max(t + a, t + h), r / 3); return g; };
  const osc = (type, f, t, e, to, det = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(to); o.start(t); o.stop(e); return o; };
  const lowpass = (f, q, to) => { const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  const I = {
    pluck(ch, t, m, v, len = 2) {
      const s = strings.reduce((a, b) => (Math.abs(b.m - m) < Math.abs(a.m - m) ? b : a)), n = ctx.createBufferSource(), g = env(t, 0.002, len * 0.6, len * 0.5, v);
      n.buffer = s.b; n.playbackRate.value = hz(m) / s.f0; n.connect(g); g.connect(CH[ch]); n.start(t); n.stop(t + len + 0.4);
    },
    flute(t, m, d, v) {
      const g = env(t, 0.07, d * 0.86, 0.16, v), f = hz(m), e = t + d + 0.3, l = lowpass(2600, 0.4, g), h = ctx.createGain(), vib = ctx.createOscillator(), vg = ctx.createGain(), n = ctx.createBufferSource(), nb = ctx.createBiquadFilter(), ng = ctx.createGain();
      g.connect(CH.flute); const o = osc('sine', f, t, e, l); h.gain.value = 0.20; h.connect(l); const o2 = osc('triangle', f * 2, t, e, h);
      vib.frequency.value = 5.1; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(d, 0.6)); vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency); vib.start(t); vib.stop(e);
      n.buffer = noise; n.loop = true; nb.type = 'bandpass'; nb.frequency.value = f * 2; nb.Q.value = 2; ng.gain.value = 0.10; n.connect(nb); nb.connect(ng); ng.connect(g); n.start(t, Math.random()); n.stop(e);
    },
    /** Archet : vielle seule ou nappe selon l'attaque et la voie. */
    bow(ch, t, m, d, v, a = 0.12, cut = 1500) { const g = env(t, a, d * 0.92, 0.3, v), l = lowpass(cut, 0.6, g), f = hz(m), e = t + d + 0.5; g.connect(CH[ch]); osc('sawtooth', f, t, e, l, -5); osc('sawtooth', f, t, e, l, 6); },
    bass(t, m, d, v) { const g = env(t, 0.05, d * 0.9, 0.3, v); g.connect(CH.low); osc('triangle', hz(m), t, t + d + 0.4, g); osc('sine', hz(m) * 2, t, t + d + 0.4, g, 3); },
    horn(t, m, d, v) { const g = env(t, 0.05, d * 0.85, 0.18, v), l = lowpass(500, 0.8, g), f = hz(m), e = t + d + 0.3; l.frequency.setValueAtTime(420, t); l.frequency.linearRampToValueAtTime(1700, t + 0.09); l.frequency.setTargetAtTime(900, t + 0.12, 0.2); g.connect(CH.brass); osc('sawtooth', f, t, e, l, -4); osc('sawtooth', f, t, e, l, 5); osc('square', f / 2, t, e, l); },
    drum(t, f, v, d = 0.3) { const g = env(t, 0.003, 0.01, d * 1.6, v), o = osc('sine', f, t, t + d * 2 + 0.1, g); o.frequency.setValueAtTime(f * 1.9, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.06); g.connect(CH.drum); I.hit(t, 420, 0.8, v * 0.35, 0.05, 'drum'); },
    hit(t, f, q, v, d, ch = 'tamb') { const g = env(t, 0.002, 0.004, d, v), b = ctx.createBiquadFilter(), n = ctx.createBufferSource(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; n.buffer = noise; n.connect(b); b.connect(g); g.connect(CH[ch]); n.start(t, Math.random() * 1.5); n.stop(t + d * 2 + 0.1); },
  };
  /** Joue une mesure à l'instant t. x : intensité. Renvoie sa durée. */
  function bar(n, t, x) {
    const { ch, mel, who } = SCORE[n % BARS], [b, ...v3] = ch, u = lerp(0.355, 0.285, x), L = u * 6, hum = () => (Math.random() - 0.5) * 0.012, q = Math.min(1, x * 1.6), hot = Math.max(0, (x - 0.25) / 0.75);
    // --- fond : bourdon, nappe, harpe
    I.bass(t, b, L, 0.062 + 0.05 * x);
    v3.forEach((m, i) => I.bow('pad', t, m, L, 0.010 + 0.007 * x, 0.55 - 0.3 * x, 700 + 900 * x + i * 60));
    const tri = [b + 12, v3[0], v3[1], v3[2], v3[1], v3[0]];
    tri.forEach((m, i) => { if (who || i % 2 === 0 || x > 0.2) I.pluck('harp', t + i * u + hum(), m, (i ? 0.12 : 0.14) * (1 - 0.35 * hot), 1.8); });
    if (!who) [v3[2] + 12, v3[1] + 12, v3[0] + 12].forEach((m, i) => I.pluck('lute', t + (i * 2 + 1) * u + hum(), m, 0.085, 2));
    // --- mélodie
    let p = 0;
    for (const [m, d] of mel) {
      const at = t + p * u + hum(), len = d * u; p += d;
      if (!m) continue;
      if (who === 'lute' || who === 'both') { I.pluck('lute', at, m, 0.40, Math.max(1.2, len * 1.4)); if (d >= 3) I.pluck('lute', at + u * 2, m - 12, 0.07, 1.2); }
      if (who === 'flute' || who === 'both') I.flute(at, m + (m < 67 ? 12 : 0), len, 0.20);
      if (who === 'viol') I.bow('viol', at, m, len, 0.085, 0.10, 2300);
      if (hot > 0.05) { I.horn(at, m, len, 0.085 * hot); if (hot > 0.6) I.bow('viol', at, m + 12, len, 0.022 * hot, 0.05, 2600); }
    }
    // --- tambours : un souffle en paix, une marche au combat
    I.drum(t, 62, 0.07 + 0.26 * x, 0.30);
    if (n % 2) I.hit(t + 3 * u, 2300, 1.2, 0.02 + 0.03 * x, 0.07);
    if (q > 0.12) {
      I.drum(t + 3 * u, 74, 0.22 * q, 0.22);
      for (const i of [2, 5]) I.drum(t + i * u, 112, 0.15 * q, 0.14);
      for (let i = 0; i < 6; i++) I.hit(t + i * u, 6400, 1.4, (i % 3 ? 0.05 : 0.09) * q, 0.05);
    }
    if (hot > 0.05) {
      for (let i = 0; i < 6; i++) { I.bow('low', t + i * u, (i === 3 || i === 5 ? b + 7 : b) + 12, u * 0.55, (i % 3 ? 0.040 : 0.060) * hot, 0.012, 1500); if (hot > 0.5) I.drum(t + (i + 0.5) * u, 96, 0.10 * hot, 0.10); }
      if (n % 4 === 3) for (let i = 0; i < 6; i++) I.drum(t + (3 + i * 0.5) * u, 88 + i * 6, (0.12 + i * 0.03) * hot, 0.14);
      I.horn(t, b + 12, L * 0.8, 0.028 * hot); I.horn(t, b + 19, L * 0.8, 0.028 * hot);
      if (n % 8 === 0) I.hit(t, 5200, 0.5, 0.10 * hot, 1.4);
    }
    return L;
  }
  return { bus, bar };
}

// ---- lecture en direct ----
let orc = null, ctx = null, n = 0, next = 0, level = 0, goal = 0, calm = false;
export const musicBus = () => orc?.bus;
export function startMusic(c, out) {
  ctx = c; orc = orchestra(c, out); orc.bus.gain.value = 0; next = c.currentTime + 0.3; n = 0;
  setInterval(tick, 180);
}
function tick() {
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  if (document.hidden) { next = Math.max(next, now + 0.4); return; }
  // Montée en 2 s environ, retour au calme en une douzaine de secondes.
  level += (goal - level) * (goal > level ? 0.09 : 0.016);
  if (next < now) next = now + 0.1;
  if (next - now < 0.5) { next += orc.bar(n, next, calm ? level * 0.3 : level); n = (n + 1) % BARS; }
}
/** Intensité voulue (0 à 1) ; quiet : partie en pause. */
export function setMood(x, quiet) { goal = Math.max(0, Math.min(1, x)); calm = !!quiet; }
export const mood = () => ({ level: +level.toFixed(3), goal, bar: n });
/** Rendu hors ligne pour les contrôles : bars mesures à partir de from, à l'intensité x. */
export async function renderMusic(from, bars, x, sr = 32000) {
  const off = new OfflineAudioContext(2, Math.ceil(sr * (bars * 2.2 + 3)), sr), o = orchestra(off, off.destination); o.bus.gain.value = 1;
  let t = 0.05; for (let i = 0; i < bars; i++) t += o.bar(from + i, t, typeof x === 'function' ? x(i / bars) : x);
  return { buf: await off.startRendering(), end: t };
}
