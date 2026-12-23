// Sons synthétisés (WebAudio), sans fichier externe.
export const AU = { c: null, on: true, last: {} };
export function initAudio() {
  if (AU.c) return;
  try {
    AU.c = new (window.AudioContext || window.webkitAudioContext)();
  } catch (_) {}
}
export function tone(f, dur, type, vol, f2, delay = 0) {
  const c = AU.c,
    t = c.currentTime + delay,
    o = c.createOscillator(),
    g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}
export function sfx(n) {
  if (!AU.on || !AU.c) return;
  try {
    if (AU.c.state === 'suspended') AU.c.resume();
    const now = AU.c.currentTime;
    if (AU.last[n] && now - AU.last[n] < 0.07) return;
    AU.last[n] = now;
    switch (n) {
      case 'sel':
        tone(720, 0.06, 'triangle', 0.05);
        break;
      case 'cmd':
        tone(480, 0.07, 'triangle', 0.05, 620);
        break;
      case 'hit':
        tone(170, 0.07, 'square', 0.025, 90);
        break;
      case 'arrow':
        tone(1300, 0.06, 'sawtooth', 0.012, 700);
        break;
      case 'throw':
        tone(220, 0.18, 'triangle', 0.04, 120);
        break;
      case 'boom':
        tone(90, 0.35, 'sawtooth', 0.05, 40);
        break;
      case 'die':
        tone(260, 0.18, 'triangle', 0.035, 120);
        break;
      case 'ready':
        tone(560, 0.09, 'triangle', 0.04);
        tone(760, 0.12, 'triangle', 0.04, null, 0.09);
        break;
      case 'done':
        tone(523, 0.12, 'triangle', 0.05);
        tone(659, 0.12, 'triangle', 0.05, null, 0.12);
        tone(784, 0.2, 'triangle', 0.05, null, 0.24);
        break;
      case 'alert':
        tone(330, 0.18, 'square', 0.04);
        tone(250, 0.25, 'square', 0.04, null, 0.2);
        break;
      case 'err':
        tone(160, 0.14, 'square', 0.035);
        break;
    }
  } catch (_) {}
}
