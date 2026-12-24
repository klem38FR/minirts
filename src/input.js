// Souris, tactile et clavier. Traduit les gestes en ordres de jeu.
import { TS, MW, MH, DEF, TREE } from './config.js';
import { G, terrain, expl, tIdx, bus, own, foe } from './sim/state.js';
import { seeEnt, seenBy } from './sim/core.js';
import { ownUnits, ownBlds, smart, setRally, doTarget, cancelMode, moveGhost, confirmPlace, placeOk, treeAt } from './sim/commands.js';
import { cam, project, ray, groundAt, zoomAt, panCam, clampCam } from './render/camera.js';
import { BH } from './render/renderer.js';
import { groundH, standH } from './render/terrain.js';
import { $, setSel, refreshUI, hideTip, msg, captureKey, capturing, closeKeys, hooks, coarse } from './ui.js';
import { initAudio } from './audio.js';
import { normKey, baseKey, globalAction, keyOf, held as mod } from './keys.js';

const cv = $('#view'), mini = $('#mini');
const ptrs = new Map();
let gest = null, lastTap = { t: 0, id: 0 }, eyeBack = null, ctl = { pause() {} };
export const setControls = (c) => (ctl = c);

/** Entité sous le pointeur : unités d'abord (distance écran), puis volumes des bâtiments. */
function pick(sx, sy) {
  let best = null, bd = 1e9;
  const tol = G.lastTouch ? 16 : 5;
  for (const e of G.ents) {
    if (e.dead || e.isB || e.inside || (foe(e) && !seeEnt(e))) continue;
    const x = e.x / 16, z = e.y / 16, air = e.kind === 'airship', h = air ? 2.4 : e.kind === 'knight' ? 1.4 : 0.9, p = project(x, standH(e, x, z) + h, z);
    if (!p) continue;
    const s = cam.focal / p[2], rx = (air ? 1.7 : e.r / 16) * s * 0.9, ry = h * s;
    const d = Math.hypot(Math.max(0, Math.abs(p[0] - sx) - rx), Math.max(0, Math.abs(p[1] - sy) - ry));
    const k = d + p[2] * 0.01;
    if (d < tol && k < bd) (bd = k), (best = e);
  }
  if (best) return best;
  const { o, d } = ray(sx, sy);
  bd = 1e9;
  for (const e of [...G.ents, ...G.plans]) {
    if (e.dead || !e.isB || (e.plan && !own(e)) || (foe(e) && !seenBy(e)) || (e.kind === 'mine' && !expl[tIdx(e.tx, e.ty)])) continue;
    const g = standH(e, e.x / 16, e.y / 16), m = e.w > 1 ? 0.25 : 0;
    const lo = [e.tx * 2 + m, g, e.ty * 2 + m], hi = [(e.tx + e.w) * 2 - m, g + Math.min(BH[e.kind] * 0.72, 6) * (e.done ? 1 : e.plan ? 0.5 : 0.4 + 0.6 * e.prog), (e.ty + e.h) * 2 - m];
    let a = 0, b = 1e9;
    for (let i = 0; i < 3; i++) {
      const u = (lo[i] - o[i]) / d[i], v = (hi[i] - o[i]) / d[i];
      a = Math.max(a, Math.min(u, v));
      b = Math.min(b, Math.max(u, v));
    }
    if (a <= b && a < bd) (bd = a), (best = e);
  }
  return best;
}
/** Position au sol en px de simulation ; avec un paysan choisi, vise aussi le feuillage des arbres. */
function aim(sx, sy) {
  const g = groundAt(sx, sy), r = { x: Math.max(1, Math.min(MW * TS - 1, g.x * 16)), y: Math.max(1, Math.min(MH * TS - 1, g.z * 16)) };
  const gather = G.mode?.cmd === 'gather' || G.mode?.cmd === 'rally' || (!G.mode && (ownUnits().some((u) => u.kind === 'worker') || ownBlds().length));
  if (gather && treeAt(r.x, r.y) == null)
    for (let t = Math.max(0, g.t - 9); t < g.t; t += 0.25) {
      const x = g.o[0] + g.d[0] * t, y = g.o[1] + g.d[1] * t, z = g.o[2] + g.d[2] * t, tx = (x / 2) | 0, ty = (z / 2) | 0;
      if (tx < 1 || ty < 1 || tx >= MW - 1 || ty >= MH - 1 || y > 4.6) continue;
      if (terrain[tIdx(tx, ty)] === TREE && expl[tIdx(tx, ty)] && Math.hypot(x - tx * 2 - 1, z - ty * 2 - 1) < (y > 1.6 ? 0.95 : 0.35)) return { x: (tx + 0.5) * TS, y: (ty + 0.5) * TS };
    }
  return r;
}
const onScreen = (e) => { const x = e.x / 16, z = e.y / 16, p = project(x, standH(e, x, z) + 0.8, z); return p && p[0] >= 0 && p[0] <= cam.W && p[1] >= 0 && p[1] <= cam.H; };
function selectSame(e) {
  const a = G.ents.filter((o) => !o.dead && !o.inside && o.team === e.team && o.kind === e.kind && (own(o) || seeEnt(o)) && onScreen(o));
  setSel(a.length ? a : [e]);
}
function boxSelect(b, add) {
  const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
  const us = [], bl = [];
  for (const e of G.ents) {
    if (e.dead || !own(e) || e.inside) continue;
    const x = e.x / 16, z = e.y / 16, p = project(x, standH(e, x, z) + (e.isB ? 1 : 0.8), z);
    if (!p || p[0] < x0 - 4 || p[0] > x1 + 4 || p[1] < y0 - 4 || p[1] > y1 + 4 || (cam.ground > 0.6 && p[2] > 45)) continue;
    (e.isB ? bl : us).push(e);
  }
  if (us.length) {
    // Cadre mixte : les combattants d'abord, sans emmener les paysans au front.
    const mil = us.filter((u) => u.kind !== 'worker' && u.kind !== 'airship');
    setSel(add ? [...new Set([...ownUnits(), ...us])] : mil.length ? mil : us);
  } else if (!add) setSel(bl.slice(0, 1));
}
function leftClick(sx, sy, shift, ctrl) {
  const w = aim(sx, sy), e = pick(sx, sy);
  if (G.mode) {
    if (G.mode.t === 'place') { moveGhost(w.x, w.y); confirmPlace(shift); } else doTarget(w.x, w.y, shift, e);
    return;
  }
  const now = performance.now();
  if (!e) { if (!shift) setSel([]); return; }
  const dbl = now - lastTap.t < 350 && lastTap.id === e.id;
  lastTap = { t: now, id: e.id };
  if ((dbl || ctrl) && (!e.isB || own(e))) selectSame(e);
  else if (shift && own(e) && !e.isB) { const s = ownUnits(); setSel(s.includes(e) ? s.filter((x) => x !== e) : [...s, e]); }
  else setSel([e]);
}
function tap(sx, sy) {
  const w = aim(sx, sy), e = pick(sx, sy);
  if (G.mode) { if (G.mode.t === 'place') { moveGhost(w.x, w.y); refreshUI(true); } else doTarget(w.x, w.y, false, e); return; }
  const own = ownUnits(), now = performance.now(), dbl = e && now - lastTap.t < 380 && lastTap.id === e.id;
  lastTap = { t: now, id: e ? e.id : 0 };
  if (e && own(e)) {
    const ws = own.length && own.some((u) => u.kind === 'worker');
    if (e.isB && !G.sel.includes(e) && ((ws && (!e.done || (e.hp < e.maxhp && !own.some((u) => u.carry)))) || (e.done && DEF[e.kind].drop && own.some((u) => u.carry) && own.every((u) => u.kind === 'worker')))) return smart(own, w.x, w.y, false, e);
    return dbl ? selectSame(e) : setSel([e]);
  }
  if (own.length) return smart(own, w.x, w.y, false, e);
  setSel(e ? [e] : []);
}
function rightClick(sx, sy, sh) {
  if (G.mode) return cancelMode();
  const w = aim(sx, sy), e = pick(sx, sy), us = ownUnits();
  if (us.length) return smart(us, w.x, w.y, sh, e);
  const b = ownBlds();
  if (b.length && b[0].done && DEF[b[0].kind].train) setRally(w.x, w.y, e);
}
const live = () => G && G.state === 'play' && !G.paused && !G.wait;
const drag = (x0, y0, x1, y1) => {
  if (cam.ground > 0.45) return panCam(-(x1 - x0) / Math.min(cam.ppm, 200), (y1 - y0) / Math.min(cam.ppm, 200) * 1.6);
  const a = groundAt(x0, y0), b = groundAt(x1, y1);
  cam.follow = null; cam.x -= b.x - a.x; cam.z -= b.z - a.z; clampCam();
};
for (const c of [cv, mini]) c.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('pointerdown', (e) => {
  initAudio();
  if (!live()) return;
  e.preventDefault();
  try { cv.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
  const p = { id: e.pointerId, x: e.offsetX, y: e.offsetY, sx: e.offsetX, sy: e.offsetY, type: e.pointerType };
  ptrs.set(e.pointerId, p);
  G.lastTouch = e.pointerType !== 'mouse';
  hideTip();
  if (!G.lastTouch) {
    if (e.button === 2) { ptrs.delete(e.pointerId); return rightClick(p.x, p.y, mod(e, 'mod.queue')); }
    gest = e.button === 1 ? { mode: mod(e, 'mod.queue') ? 'pan' : 'orbit', id: p.id } : { mode: 'press', id: p.id, shift: mod(e, 'mod.queue'), ctrl: mod(e, 'mod.group') };
    return;
  }
  if (ptrs.size >= 2) return startPinch();
  if (G.mode && G.mode.t === 'place') return void (gest = { mode: 'ghost', id: p.id });
  gest = { mode: 'press', id: p.id };
  gest.lp = setTimeout(() => {
    if (gest && gest.mode === 'press' && gest.id === p.id) { gest.mode = 'box'; G.box = { x0: p.sx, y0: p.sy, x1: p.x, y1: p.y }; navigator.vibrate?.(12); }
  }, 420);
});
cv.addEventListener('pointermove', (e) => {
  if (!G) return;
  G.mouse = { x: e.offsetX, y: e.offsetY, in: true, type: e.pointerType };
  const p = ptrs.get(e.pointerId), ghost = G.mode && G.mode.t === 'place';
  if (!p) { if (e.pointerType === 'mouse' && ghost) { const w = groundAt(e.offsetX, e.offsetY); moveGhost(w.x * 16, w.z * 16); } return; }
  const ox = p.x, oy = p.y;
  p.x = e.offsetX; p.y = e.offsetY;
  if (!gest) return;
  if (gest.mode === 'pinch') return updPinch();
  if (gest.id !== p.id) return;
  // Un pont se trace d'un geste : chaque case d'eau survolée, bouton enfoncé, reçoit sa travée.
  if (gest.mode === 'press' && ghost && G.mode.kind === 'bridge' && p.type === 'mouse') { const w = groundAt(p.x, p.y); moveGhost(w.x * 16, w.z * 16); if (G.mode.ok) { gest.traced = true; confirmPlace(true); } return; }
  if (gest.mode === 'press' && Math.hypot(p.x - p.sx, p.y - p.sy) > (p.type === 'mouse' ? 6 : 10)) {
    if (p.type !== 'mouse') { clearTimeout(gest.lp); gest.mode = 'pan'; } else if (!G.mode) { gest.mode = 'box'; G.box = { x0: p.sx, y0: p.sy, x1: p.x, y1: p.y }; }
  }
  if (gest.mode === 'pan') drag(ox, oy, p.x, p.y);
  else if (gest.mode === 'orbit') { cam.yaw += (p.x - ox) * 0.006; cam.look += (p.y - oy) * 0.004; clampCam(); }
  else if (gest.mode === 'box') { G.box.x1 = p.x; G.box.y1 = p.y; }
  else if (gest.mode === 'ghost' && ghost) { const w = groundAt(p.x, p.y - 40); moveGhost(w.x * 16, w.z * 16); }
});
function endPtr(e, cancel) {
  const p = ptrs.get(e.pointerId);
  ptrs.delete(e.pointerId);
  if (!p || !gest) return;
  if (gest.mode === 'pinch') { if (ptrs.size < 2) gest = null; return; }
  if (gest.id !== p.id) return;
  clearTimeout(gest.lp);
  const g = gest, box = G && G.box;
  gest = null;
  if (G) G.box = null;
  if (!cancel && live()) {
    if (g.traced) return;
    if (g.mode === 'press') p.type === 'mouse' ? leftClick(p.x, p.y, g.shift, g.ctrl) : tap(p.x, p.y);
    else if (g.mode === 'box' && box) boxSelect(box, g.shift);
    else if (g.mode === 'ghost') { if (Math.hypot(p.x - p.sx, p.y - p.sy) < 10) tap(p.x, p.y); else refreshUI(true); }
  }
}
cv.addEventListener('pointerup', (e) => endPtr(e, false));
cv.addEventListener('pointercancel', (e) => endPtr(e, true));
cv.addEventListener('pointerleave', (e) => { if (G && G.mouse && e.pointerType === 'mouse') G.mouse.in = false; });
const two = () => { const [a, b] = [...ptrs.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
function startPinch() { clearTimeout(gest?.lp); G.box = null; gest = { mode: 'pinch', p: two() }; }
function updPinch() {
  if (ptrs.size < 2) return;
  const q = two(), p = gest.p;
  let da = q.a - p.a;
  if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
  drag(p.x, p.y, q.x, q.y);
  zoomAt(q.x, q.y, Math.log(q.d / p.d) / 3.13);
  cam.yaw -= da;
  gest.p = q;
}
cv.addEventListener('wheel', (e) => {
  if (!live()) return;
  e.preventDefault();
  // Amplitude réelle bornée : un pavé tactile ne traverse plus tout le zoom d'un geste.
  zoomAt(e.offsetX, e.offsetY, Math.max(-0.075, Math.min(0.075, -e.deltaY * (e.deltaMode ? 24 : 1) * 0.0007)));
}, { passive: false });
// ---- mini-carte ----
let miniDrag = false;
function miniPos(e) {
  const r = mini.getBoundingClientRect(), a = Math.PI / 2 + cam.cYaw, k = Math.abs(Math.cos(a)) + Math.abs(Math.sin(a));
  const u = ((e.clientX - r.left) / r.width - 0.5) * k, v = ((e.clientY - r.top) / r.height - 0.5) * k, c = Math.cos(a), s = Math.sin(a);
  return { x: Math.max(0, Math.min(1, u * c - v * s + 0.5)) * MW * TS, y: Math.max(0, Math.min(1, u * s + v * c + 0.5)) * MH * TS };
}
const go = (x, y) => { cam.follow = null; cam.x = x / 16; cam.z = y / 16; clampCam(); };
mini.addEventListener('pointerdown', (e) => {
  initAudio();
  if (!live()) return;
  e.preventDefault();
  const p = miniPos(e);
  if (e.button === 2) { const us = ownUnits(); if (us.length) smart(us, p.x, p.y, mod(e, 'mod.queue'), null); else if (ownBlds().length) setRally(p.x, p.y, null); return; }
  if (G.mode && G.mode.t === 'target') return doTarget(p.x, p.y, mod(e, 'mod.queue'), null);
  go(p.x, p.y); miniDrag = true;
  try { mini.setPointerCapture(e.pointerId); } catch { /* idem */ }
});
mini.addEventListener('pointermove', (e) => { if (miniDrag) { const p = miniPos(e); go(p.x, p.y); } });
for (const t of ['pointerup', 'pointercancel']) mini.addEventListener(t, () => (miniDrag = false));
hooks.center = go;
hooks.place = () => { const m = G.mouse && G.mouse.in && !G.lastTouch ? G.mouse : { x: cam.W / 2, y: cam.H / 2 }, w = groundAt(m.x, m.y); return [w.x * 16, w.z * 16]; };

// ---- clavier ----
const held = new Set();
function cycle(list, key) { if (!list.length) return null; G[key] = ((G[key] ?? -1) + 1) % list.length; return list[G[key]]; }
export function selectIdle() { const w = cycle(G.ents.filter((e) => !e.dead && own(e) && e.kind === 'worker' && e.order.t === 'idle'), 'idleI'); if (!w) return msg('Aucun paysan inactif.'); setSel([w]); go(w.x, w.y); }
export function selectArmy() { const a = G.ents.filter((e) => !e.dead && own(e) && !e.isB && e.kind !== 'worker' && e.kind !== 'airship'); if (!a.length) return msg('Aucune unité militaire.'); setSel(a); }
/** Bascule entre la vue d'ensemble et la hauteur de tête, derrière l'unité choisie s'il y en a une. */
export function toggleEye() {
  if (cam.zoom > 0.92) { const b = eyeBack || { zoom: 0.35, yaw: G.homeYaw }; cam.follow = null; cam.zoom = b.zoom; cam.yaw = b.yaw; cam.look = 0; return; }
  eyeBack = { zoom: cam.zoom, yaw: cam.yaw };
  const u = ownUnits()[0];
  if (u && !u.inside) { cam.follow = u; let d = u.dir - cam.yaw; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; cam.yaw += d; }
  cam.zoom = 1; cam.look = 0;
}
export function toggleQueue() {
  G.shiftLock = !G.shiftLock;
  $('#bQueue').classList.toggle('on', G.shiftLock); $('#bQueue').hidden = !G.shiftLock && !coarse;
  if (!G.shiftLock && G.mode && G.mode.t === 'place') { G.mode = null; G.menu = 'main'; }
  msg(G.shiftLock ? 'File d’ordres activée : les ordres s’enchaînent.' : 'File d’ordres désactivée.');
  refreshUI(true);
}
const ACT = {
  'sys.cancel': () => { if (G.mode) cancelMode(); else if (G.menu !== 'main') { G.menu = 'main'; refreshUI(true); } else if (G.sel.length) setSel([]); else ctl.pause(); },
  'sys.place': (e) => { if (G.mode && G.mode.t === 'place') confirmPlace(mod(e, 'mod.queue')); },
  'cam.eye': toggleEye, 'sel.army': selectArmy, 'sel.idle': selectIdle, 'sys.queue': toggleQueue, 'sys.pause': () => ctl.pause(),
  'cam.follow': () => { const u = ownUnits()[0]; cam.follow = cam.follow ? null : u || null; msg(cam.follow ? 'La vue suit l’unité.' : 'Suivi arrêté.'); },
  'cam.reset': () => { cam.follow = null; cam.zoom = 0.35; cam.yaw = G.homeYaw; cam.look = 0; },
  'sel.hall': () => { const h = cycle(G.ents.filter((e) => !e.dead && own(e) && e.kind === 'hall'), 'hallI'); if (h) { setSel([h]); go(h.x, h.y); } },
  'sel.alert': () => { const p = G.alertPos || G.sel[0]; if (p) go(p.x, p.y); },
};
const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '');
addEventListener('keydown', (e) => {
  if (capturing()) return captureKey(e);
  if (typing(e)) return;
  if (!$('#ovKeys').hidden) { if (e.key === 'Escape') closeKeys(); return; }
  if (!G || G.state !== 'play') return;
  const k = normKey(e), b = baseKey(e);
  // Les modificateurs « groupe » et « enchaîner » se combinent avec les touches de groupe.
  const act = /^grp\./.test(globalAction(b)) ? globalAction(b) : globalAction(k);
  if (G.paused || G.wait) { if (act === 'sys.pause' || act === 'sys.cancel') { e.preventDefault(); ctl.resume(); } return; }
  if (act?.startsWith('grp.')) { e.preventDefault(); return group(act.slice(4), mod(e, 'mod.group'), mod(e, 'mod.queue')); }
  if (act === 'sys.place' && !(G.mode && G.mode.t === 'place') && e.target?.tagName === 'BUTTON') return; // Entrée active le bouton choisi
  const c = (G.cmdL || []).find((c) => c.key && c.key === k);
  if (c) { e.preventDefault(); if (!e.repeat) c.fn(); return; }
  if (!act) return;
  e.preventDefault();
  if (ACT[act]) { if (!e.repeat) ACT[act](e); } else { held.add(act); heldCode[e.code] = act; }
});
const heldCode = {};
addEventListener('keyup', (e) => {
  if (heldCode[e.code]) { held.delete(heldCode[e.code]); delete heldCode[e.code]; }
  if (!mod(e, 'mod.queue') && G && G.mode && G.mode.t === 'place' && G.placedQ) { G.mode = null; G.placedQ = false; G.menu = 'main'; refreshUI(true); }
});
addEventListener('blur', () => held.clear());
function group(k, set, add) {
  if (set) {
    const s = G.sel.filter((x) => !x.dead && own(x));
    if (s.length) { G.groups[k] = s; bus.act(); msg(`Groupe ${k} : ${s.length} élément${s.length > 1 ? 's' : ''}.`); }
    return;
  }
  const g = (G.groups[k] || []).filter((x) => !x.dead && own(x));
  if (!g.length) return;
  const t = performance.now();
  if (add) return setSel([...new Set([...G.sel.filter((x) => own(x)), ...g])]);
  if (g.length === G.sel.length && g.every((x) => G.sel.includes(x)) && t - (G.grpT || 0) < 400) go(g[0].x, g[0].y);
  G.grpT = t;
  setSel(g);
}
export function scrollCam(dt) {
  const s = (cam.ground > 0.5 ? 7 : cam.view * 1.05) * dt;
  let dx = 0, dy = 0;
  if (held.has('cam.left')) dx -= s; if (held.has('cam.right')) dx += s; if (held.has('cam.up')) dy += s; if (held.has('cam.down')) dy -= s;
  if (held.has('cam.rotl')) cam.yaw -= dt * 1.7; if (held.has('cam.rotr')) cam.yaw += dt * 1.7;
  if (held.has('cam.tup')) cam.look -= dt * 0.8; if (held.has('cam.tdn')) cam.look += dt * 0.8;
  if (held.has('cam.in')) zoomAt(cam.W / 2, cam.H / 2, dt * 0.6); if (held.has('cam.out')) zoomAt(cam.W / 2, cam.H / 2, -dt * 0.6);
  const m = G.mouse;
  if (m && m.in && m.type === 'mouse' && !gest && document.hasFocus() && cam.ground < 0.5) {
    const b = 10;
    if (m.x < b) dx -= s; if (m.x > cam.W - b) dx += s; if (m.y < b) dy += s; if (m.y > cam.H - b) dy -= s;
  }
  if (dx || dy) panCam(dx, cam.ground > 0.5 ? dy : dy * 1.4);
}
$('#bIdle').addEventListener('click', () => { if (live()) selectIdle(); });
$('#bArmy').addEventListener('click', () => { if (live()) selectArmy(); });
$('#bEye').addEventListener('click', () => { if (live()) toggleEye(); });
// Boutons de rotation (souris ou doigt), à maintenir
for (const [b, a] of [['#bRotL', 'cam.rotl'], ['#bRotR', 'cam.rotr']]) {
  $(b).addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); held.add(a); });
  for (const t of ['pointerup', 'pointerleave', 'pointercancel']) $(b).addEventListener(t, () => held.delete(a));
}
$('#bPause').addEventListener('click', () => ctl.pause());
$('#bQueue').addEventListener('click', () => { if (live()) toggleQueue(); });
if (coarse) $('#bQueue').hidden = false;
