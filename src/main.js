// Assemblage : simulation à pas fixe, rendu 3D interpolé, menus.
import './style.css';
import models from '../assets/models.bin.gz';
import { MW, MH, NT, TS, DIFF, TREE, WATER } from './config.js';
import { G, bus, terrain, expl, vis, bmap, tIdx, tileOf, ME, setMe, own, foe } from './sim/state.js';
import { createGame, step, STEP } from './sim/world.js';
import * as core from './sim/core.js';
const { seeEnt, seenBy } = core;
import { ordPt } from './sim/commands.js';
import { readPack } from './render/gl.js';
import { createRenderer, BH } from './render/renderer.js';
import { cam, updateCam, snapCam, project, viewQuad } from './render/camera.js';
import { groundH, standH } from './render/terrain.js';
import { $, msg, refreshUI, setIcons, blankUI, resetUI, hideTip, segInit, coarse, names } from './ui.js';
import { sfx, hear, AU, volumes, initAudio, probe, REPERTOIRE } from './audio.js';
import { setMood, mood, renderMusic } from './music.js';
import { apm } from './apm.js';
import { multi, remote, sendCmd } from './multi.js';
import { alpha, clientTick } from './net/sync.js';
import { cleanName } from '../worker/room-core.js';
import { loadKeys } from './keys.js';
import { scrollCam, setControls } from './input.js';

let R = null, acc = 0, lastT = 0, uiT = 0, chosen = 'normal', qual = 'auto', scale = 1, slow = 0, tipT = 0, dirtySize = false;
const cv = $('#view'), ov = $('#ov2'), octx = ov.getContext('2d'), mini = $('#mini'), mctx = mini.getContext('2d');
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* indisponible */ } } };

const seesPx = (x, y) => G.reveal || vis[tIdx(tileOf(x), tileOf(y))];
// Chaque événement va au joueur local s'il le concerne, et à l'invité quand on héberge (filtré par sa visibilité).
Object.assign(bus, {
  sfx, ui: refreshUI, act: () => apm.act(), send: sendCmd, end: endGame,
  msg: (t, cls, team = ME) => (team === ME ? msg(t, cls) : remote('msg', t, cls)),
  fx: (t, x, y, e) => { if (seesPx(x, y)) R.fx(t, x, y, e); remote('fx', t, x, y, e); },
  cue: (n, x, y, k) => { if (seesPx(x, y)) hear(n, Math.hypot(x / 16 - cam.cx, y / 16 - cam.cz) / (cam.view + 12), k); remote('cue', n, x, y, k); },
  tree: (i) => { R.treeCut(i); mmDirty = true; remote('tree', i); },
  built: (b) => R.built(b),
  decal: (d) => remote('decal', d),
  alert: (team, x, y, big) => { if (team !== ME) return remote('alert', x, y, big); G.alertPos = { x, y }; if (big) { G.pings.push({ x, y, t: 3 }); sfx('alert'); } },
});
cam.blocked = (x, y, z) => { const i = ((z / 2) | 0) * MW + ((x / 2) | 0), id = bmap[i]; if (!id) return false; const b = G.byId.get(id); return !!b && y < BH[b.kind] * 0.7; };

// ---- taille et qualité ----
function resize() {
  const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1);
  R.resize(Math.max(1, Math.round(w * d * scale)), Math.max(1, Math.round(h * d * scale)));
  ov.width = Math.round(w * d); ov.height = Math.round(h * d);
}
const primeCam = () => updateCam(0, Math.max(1, cv.clientWidth), Math.max(1, cv.clientHeight));
function setQual(q) {
  qual = q; store.set('tdb-qualite', q); slow = 0;
  scale = q === 'basse' ? 0.7 : 1;
  R.setLod(q === 'haute' ? 0.75 : q === 'basse' ? 1.9 : coarse ? 1.5 : 1);
  R.setShadow(q === 'haute' ? 4096 : q === 'basse' || coarse ? 1024 : 2048);
  R.Q.grass = q !== 'basse';
  resize();
}
/** Mode auto : baisse la résolution si l'affichage reste sous 40 images/s, la remonte s'il y a de la marge. */
function autoQual(dt) {
  if (qual !== 'auto' || document.hidden) return;
  slow += dt > 0.026 ? 1 : dt < 0.0175 ? -0.4 : 0;
  if (slow > 70 && scale > 0.55) { scale -= 0.12; slow = 0; resize(); } else if (slow < -500 && scale < 1) { scale = Math.min(1, scale + 0.06); slow = 0; resize(); }
  slow = Math.max(-501, slow);
}

// ---- surcouche 2D : barres de vie et cadre ----
function overlay(al) {
  const d = ov.width / cam.W;
  octx.setTransform(d, 0, 0, d, 0, 0); octx.clearRect(0, 0, cam.W, cam.H);
  if (G.state !== 'play') return;
  const sel = new Set(G.sel);
  for (const e of G.ents) {
    if (e.dead || e.inside || e.kind === 'mine') continue;
    const f = e.hp / e.maxhp, s = sel.has(e);
    if ((!s && f >= 0.999 && !(e.cv > 0)) || (foe(e) && !seeEnt(e))) continue;
    const x = (e.isB ? e.x : e.px + (e.x - e.px) * al) / 16, z = (e.isB ? e.y : e.py + (e.y - e.py) * al) / 16;
    const p = project(x, standH(e, x, z) + (e.isB ? Math.min(BH[e.kind], 9) * 0.86 : e.kind === 'airship' ? 5.2 : e.kind === 'knight' ? 2.75 : e.kind === 'catapult' ? 2.1 : 2.2), z);
    if (!p || p[2] > cam.dist + 60 || (cam.ground > 0.5 && p[2] > 38)) continue;
    const k = cam.focal / p[2], w = Math.max(18, Math.min(e.isB ? 130 : 70, (e.isB ? e.w * 1.2 : 0.95) * k));
    octx.fillStyle = 'rgba(0,0,0,.65)'; octx.fillRect(p[0] - w / 2 - 1, p[1] - 1, w + 2, 6);
    octx.fillStyle = f > 0.6 ? '#78d08a' : f > 0.3 ? '#e3c04f' : '#e45f4c'; octx.fillRect(p[0] - w / 2, p[1], w * Math.max(0, f), 4);
    if (e.cv > 0) { const W = Math.max(30, w); octx.fillStyle = 'rgba(0,0,0,.7)'; octx.fillRect(p[0] - W / 2 - 1, p[1] - 10, W + 2, 7); octx.fillStyle = '#b47bff'; octx.fillRect(p[0] - W / 2, p[1] - 9, W * Math.min(1, e.cv), 5); }
  }
  if (G.box) { const b = G.box, x = Math.min(b.x0, b.x1), y = Math.min(b.y0, b.y1), w = Math.abs(b.x1 - b.x0), h = Math.abs(b.y1 - b.y0); octx.strokeStyle = '#7fe08e'; octx.fillStyle = 'rgba(127,224,142,.1)'; octx.lineWidth = 1.2; octx.fillRect(x, y, w, h); octx.strokeRect(x + 0.5, y + 0.5, w, h); }
}
// ---- mini-carte, orientée comme la vue ----
const mm = document.createElement('canvas'); mm.width = MW; mm.height = MH;
const mg = mm.getContext('2d'), mi = mg.createImageData(MW, MH); let mmDirty = true, mmV = -1;
function drawMini() {
  if (mmDirty || mmV !== G.visV) {
    for (let i = 0; i < NT; i++) { const t = terrain[i], c = t === WATER ? [42, 96, 130] : t === TREE ? [28, 66, 36] : [96, 118, 62], v = G.reveal || vis[i] ? 1 : expl[i] ? 0.5 : 0.05; mi.data[i * 4] = c[0] * v; mi.data[i * 4 + 1] = c[1] * v; mi.data[i * 4 + 2] = c[2] * v; mi.data[i * 4 + 3] = 255; }
    mg.putImageData(mi, 0, 0); mmDirty = false; mmV = G.visV;
  }
  const S = mini.width, a = -Math.PI / 2 - cam.cYaw, k = S / MW / (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a)));
  mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.clearRect(0, 0, S, S); mctx.translate(S / 2, S / 2); mctx.rotate(a); mctx.scale(k, k); mctx.translate(-MW / 2, -MH / 2);
  mctx.imageSmoothingEnabled = true; mctx.drawImage(mm, 0, 0);
  for (const e of G.ents) {
    if (e.dead || e.inside) continue;
    if (e.kind === 'mine') { if (!expl[e.ty * MW + e.tx]) continue; mctx.fillStyle = '#f2cf4a'; } else { if (foe(e) && (e.isB ? !seenBy(e) : !seeEnt(e))) continue; mctx.fillStyle = G.sel.includes(e) && own(e) ? '#d8ffe0' : e.team ? '#ff4a3a' : '#5a9aff'; }
    if (e.isB) mctx.fillRect(e.tx, e.ty, e.w, e.h); else mctx.fillRect(e.x / TS - 0.7, e.y / TS - 0.7, 1.4, 1.4);
  }
  mctx.strokeStyle = '#d3a748'; mctx.lineWidth = 0.6; mctx.strokeRect(0, 0, MW, MH);
  mctx.strokeStyle = '#fff6dc'; mctx.lineWidth = 0.8; mctx.beginPath(); viewQuad().forEach(([x, z], i) => mctx[i ? 'lineTo' : 'moveTo'](x / 2, z / 2)); mctx.closePath(); mctx.stroke();
  for (const p of G.pings) { mctx.strokeStyle = `rgba(255,90,69,${Math.min(1, p.t)})`; mctx.lineWidth = 1.2; mctx.beginPath(); mctx.arc(p.x / TS, p.y / TS, 2 + ((3 - p.t) % 1) * 9, 0, 7); mctx.stroke(); }
}

// ---- la musique suit la bataille ----
let moodT = 0;
function score(dt) {
  if ((moodT -= dt) > 0) return;
  moodT = 0.25;
  let n = 0;
  if (G.state === 'play')
    for (const e of G.ents) {
      if (e.dead || e.kind === 'mine') continue;
      // Coups reçus par les nôtres, ou coups portés sous nos yeux.
      if (own(e) && e.flash > 0) n += 2;
      else if (!e.isB && G.time - e.atkAt < 2.2 && (own(e) || seeEnt(e))) n += 1;
    }
  setMood(n ? Math.min(1, 0.42 + n * 0.035) : 0, G.paused || !!G.wait);
}

// ---- boucle ----
export function frame(dt) {
  if (dirtySize) { dirtySize = false; resize(); }
  const live = G.state === 'play' && !G.paused && !G.wait;
  if (live) {
    scrollCam(dt); apm.tick(dt); multi.frame(dt);
    if (G.remote) clientTick(dt);
    else {
      acc = Math.min(acc + dt * G.speed, STEP * 6);
      while (acc >= STEP && G.state === 'play') { step(STEP); acc -= STEP; multi.tick(); }
    }
  } else if (G.state === 'menu') { cam.yaw += dt * 0.03; cam.zoom = 0.44 + 0.05 * Math.sin(lastT / 9000); }
  const al = G.remote ? alpha(performance.now()) : acc / STEP;
  updateCam(dt, cv.clientWidth, cv.clientHeight);
  R.render(live || G.state === 'menu' ? dt : 0, al, ordPt); overlay(al); drawMini(); score(dt);
  if (G.state === 'play' && (uiT -= dt) <= 0) { uiT = 0.2; refreshUI(false); $('#apm').textContent = `${apm.now} APM`; }
}
function loop(now) {
  requestAnimationFrame(loop);
  const raw = (now - lastT) / 1000;
  lastT = now;
  if (!G) return;
  autoQual(raw);
  frame(Math.min(0.1, raw));
  if (tipT++ % 30 === 0 && !$('#fps').hidden) $('#fps').textContent = `${Math.round(1 / Math.max(raw, 0.001))} i/s · ${(R.st.tris / 1000) | 0}k tri · ${R.st.calls} appels`;
}

// ---- parties ----
let pseudo = 'Joueur';
/** Place la vue et l'interface pour la partie qui vient d'être créée. keep : retour après une coupure. */
function enterGame(keep) {
  const h = G.ents.find((e) => own(e) && e.kind === 'hall') || G.ents.find(own) || { x: 1024, y: 1024 };
  G.homeYaw = ME ? (3 * Math.PI) / 4 : -Math.PI / 4;
  R.worldReady(); mmDirty = true; acc = 0;
  const s = ME ? -1 : 1;
  if (!keep) { Object.assign(cam, { x: h.x / 16 + s, z: h.y / 16 - s, zoom: coarse ? 0.42 : 0.36, yaw: G.homeYaw, look: 0, follow: null }); snapCam(); }
  primeCam();
  for (const o of ['#ovMenu', '#ovEnd', '#ovPause', '#ovLobby', '#ovWait']) $(o).hidden = true;
  G.lastTouch = coarse; G.speed = G.mp ? 1 : G.speed; resetUI(); $('#bQueue').classList.remove('on'); $('#bQueue').hidden = !coarse;
  for (const e of document.querySelectorAll('[data-solo]')) e.hidden = G.mp;
  $('#bQuit').textContent = G.mp ? 'Abandonner et quitter le salon' : 'Quitter vers le menu';
  refreshUI(true);
}
function startGame(diff, seed = (Math.random() * 2 ** 31) | 0) {
  setMe(0); createGame(diff, seed); names[0] = pseudo; names[1] = null; apm.reset(); enterGame(false);
  const mine = G;
  msg('Envoyez vos paysans à la mine d’or et dans la forêt.');
  // Rattaché à cette partie : le conseil n'apparaît plus dans une partie relancée entre-temps.
  setTimeout(() => { if (G === mine && G.state === 'play') msg('Construisez des fermes pour augmenter le ravitaillement.'); }, 9000);
  store.set('tdb-diff', diff);
}
function menuWorld() {
  setMe(0); createGame('normal', 1234567, 'menu'); G.reveal = true; R.worldReady(); mmDirty = true;
  Object.assign(cam, { x: 20, z: 104, zoom: 0.44, yaw: -Math.PI / 4, look: 0, follow: null }); snapCam(); primeCam(); blankUI();
}
function toMenu() { for (const o of ['#ovPause', '#ovEnd', '#ovWait']) $(o).hidden = true; menuWorld(); if ($('#ovLobby').hidden) $('#ovMenu').hidden = false; }
function showPause(on, by) {
  $('#ovPause').hidden = !on; $('#pBy').textContent = by ? `Pause demandée par ${by}. Chacun de vous peut reprendre.` : ''; $('#pName').value = pseudo;
  if (on) { hideTip(); $('#bResume').focus(); }
}
function pause() { if (!G || G.state !== 'play' || G.paused || G.wait) return; if (G.mp) return multi.pause(true); G.paused = true; showPause(true); }
function resume() { if (!G || !G.paused) return; if (G.mp) return multi.pause(false); G.paused = false; showPause(false); }
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
function endGame(winner, why) {
  G.state = 'end';
  const win = winner === ME, S = G.stats, f = multi.foeApm, a = 1 - ME;
  multi.ended(winner); showPause(false); hideTip();
  $('#endT').textContent = win ? 'Victoire' : 'Défaite'; $('#endT').className = win ? 'win' : 'lose';
  $('#endL').textContent = why || (G.mp ? (win ? `Le dernier bâtiment de ${names[a]} est tombé.` : `${names[a]} a rasé votre dernier bâtiment.`) : win ? 'Le camp du Clan Écarlate est réduit en cendres. Vos terres sont en paix.' : 'Votre dernier bâtiment est tombé. Le Clan Écarlate règne sur ces terres.');
  const rows = [['Durée', fmt(G.time)], ['Actions par minute (moyenne)', apm.avg, f[0]], ['Actions par minute (pointe)', apm.peak, f[1]], ['Unités formées', 'made'], ['Ennemis éliminés', 'kills'], ['Bâtiments détruits', 'razed'], ['Unités perdues', 'lost'], ['Or récolté', 'gold'], ['Bois récolté', 'wood']];
  const t = $('#endS'); t.replaceChildren(); t.classList.toggle('duo', G.mp);
  const cell = (v, c) => { const s = document.createElement('span'); s.textContent = v; if (c) s.className = c; t.append(s); };
  if (G.mp) { cell(''); cell(names[ME], ME ? 'rd' : 'bl'); cell(names[a], ME ? 'bl' : 'rd'); }
  for (const [l, v, w] of rows) { const k = typeof v === 'string' && S[0] && v in S[0]; cell(l); cell(k ? S[ME][v] : v); if (G.mp) cell(k ? S[a][v] : w ?? ''); }
  $('#bAgain').textContent = G.mp && multi.on ? 'Retour au salon' : 'Rejouer';
  $('#bAgain').hidden = G.mp && !multi.on;
  $('#ovEnd').hidden = false;
}
function setPseudo(v) {
  pseudo = cleanName(v); store.set('tdb-pseudo', pseudo);
  for (const i of document.querySelectorAll('[data-pseudo]')) if (i !== document.activeElement) i.value = pseudo;
  if (G && G.state === 'play') names[ME] = pseudo;
  multi.rename(pseudo);
}

async function boot() {
  loadKeys();
  try {
    R = createRenderer(cv, await readPack(models));
    if (!R) throw new Error('WebGL2 n’est pas disponible dans ce navigateur.');
  } catch (e) {
    $('#loadT').textContent = `Impossible de lancer la 3D. ${e.message} Mettez le navigateur à jour ou activez l’accélération matérielle.`;
    console.error(e);
    return;
  }
  setIcons(R.portraits());
  const d = store.get('tdb-diff'); if (d && DIFF[d]) chosen = d;
  const q = store.get('tdb-qualite'); setQual(['auto', 'haute', 'basse'].includes(q) ? q : 'auto');
  segInit('#diffSeg', 'd', chosen, (v) => (chosen = v));
  segInit('#speedSeg', 's', '1', (v) => { if (G) G.speed = +v; });
  segInit('#soundSeg', 'o', '1', (v) => { AU.on = v === '1'; volumes(); });
  for (const [id, k] of [['#volFx', 'fx'], ['#volMus', 'mus']]) {
    const v = parseFloat(store.get('tdb-vol-' + k)); if (v >= 0 && v <= 1) AU[k] = v;
    $(id).value = AU[k] * 100; $(id).addEventListener('input', () => { AU[k] = $(id).value / 100; volumes(); store.set('tdb-vol-' + k, AU[k]); });
    $(id).addEventListener('change', () => { if (k === 'fx') sfx('o.rally'); });
  }
  setPseudo(store.get('tdb-pseudo') || 'Joueur');
  for (const i of document.querySelectorAll('[data-pseudo]')) i.addEventListener('change', () => { setPseudo(i.value); i.value = pseudo; });
  // Le navigateur n'autorise le son qu'après un premier geste : la musique commence dès le menu.
  for (const t of ['pointerdown', 'keydown']) addEventListener(t, initAudio, { once: true, capture: true });
  segInit('#fpsSeg', 'f', '0', (v) => ($('#fps').hidden = v === '0'));
  segInit('#qualSeg', 'q', qual, setQual);
  setControls({ pause, resume });
  $('#bStart').addEventListener('click', () => { initAudio(); startGame(chosen); });
  $('#bResume').addEventListener('click', resume);
  $('#bRestart').addEventListener('click', () => startGame(G.diff));
  $('#bAgain').addEventListener('click', () => { if (G.mp) { toMenu(); multi.lobby(); } else startGame(G.diff); });
  $('#bQuit').addEventListener('click', () => { if (G.mp) multi.quit(); toMenu(); });
  $('#bMenu').addEventListener('click', () => { if (G.mp) multi.quit(); toMenu(); });
  // Onglet masqué : le navigateur fige l'affichage, donc la partie se met en pause, pour les deux joueurs.
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); $('#loadT').textContent = 'La carte graphique a interrompu l’affichage. Rechargez la page.'; $('#load').hidden = false; });
  // Redimensionner vide les canevas : on attend l'image suivante pour éviter un éclair noir.
  new ResizeObserver(() => (dirtySize = true)).observe(cv);
  resize(); menuWorld();
  $('#load').hidden = true;
  multi.init({ enter: enterGame, menu: toMenu, end: endGame, pseudo: () => pseudo, pause: showPause });
  const dbg = new URLSearchParams(location.search);
  if (dbg.has('fps')) $('#fps').hidden = false;
  if (dbg.has('debug')) window.__tdb = { get G() { return G; }, R, cam, startGame, step, frame, snapCam, bus, core, apm, probe, REPERTOIRE, multi, mood, renderMusic };
  if (!dbg.has('stop')) requestAnimationFrame((t) => { lastT = t; loop(t); });
}
boot();
