// Actions par minute : ordres, sélections et rappels de groupe. Les mouvements de caméra ne comptent pas.
// Le temps est celui du jeu affiché, pauses exclues.
let t = 0, total = 0, peak = 0, last = [];
export const apm = {
  reset() { t = total = peak = 0; last = []; },
  act() { total++; last.push(t); },
  tick(dt) { t += dt; while (last.length && last[0] < t - 60) last.shift(); if (t > 20) peak = Math.max(peak, apm.now); },
  /** Sur la dernière minute. Au tout début, ramené à la minute avec un minimum de 10 s. */
  get now() { return Math.round((last.length * 60) / Math.min(60, Math.max(10, t))); },
  get avg() { return Math.round((total * 60) / Math.max(10, t)); },
  get peak() { return Math.max(peak, apm.avg); },
  get total() { return total; },
};
