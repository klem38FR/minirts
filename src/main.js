// Assemblage : simulation à pas fixe, rendu 3D interpolé, menus.
import './style.css';
import models from '../assets/models.bin.gz';
import { MW, MH, NT, TS, DIFF, TREE, WATER } from './config.js';
import { G, bus, terrain, expl, vis, bmap } from './sim/state.js';
import { createGame, step, STEP } from './sim/world.js';
import * as core from './sim/core.js';
const { seeEnt } = core;
import { ordPt } from './sim/commands.js';
import { readPack } from './render/gl.js';
import { createRenderer, BH } from './render/renderer.js';
import { cam, updateCam, snapCam, project, viewQuad } from './render/camera.js';
import { groundH } from './render/terrain.js';
import { $, msg, refreshUI, setIcons, blankUI, resetUI, hideTip, segInit, coarse } from './ui.js';
import { sfx, AU, initAudio } from './audio.js';
import { loadKeys } from './keys.js';
import { scrollCam, setControls } from './input.js';

let R = null, acc = 0, lastT = 0, uiT = 0, chosen = 'normal', qual = 'auto', scale = 1, slow = 0, tipT = 0, dirtySize = false;
const cv = $('#view'), ov = $('#ov2'), octx = ov.getContext('2d'), mini = $('#mini'), mctx = mini.getContext('2d');
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* indisponible */ } } };

Object.assign(bus, { msg, sfx, ui: refreshUI, fx: (...a) => R.fx(...a), tree: (i) => { R.treeCut(i); mmDirty = true; }, built: (b) => R.built(b), end: endGame });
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
    if ((!s && f >= 0.999) || (e.team === 1 && !seeEnt(e))) continue;
    const x = (e.isB ? e.x : e.px + (e.x - e.px) * al) / 16, z = (e.isB ? e.y : e.py + (e.y - e.py) * al) / 16;
    const p = project(x, groundH(x, z) + (e.isB ? Math.min(BH[e.kind], 9) * 0.86 : e.kind === 'knight' ? 2.75 : e.kind === 'catapult' ? 2.1 : 2.12), z);
    if (!p || p[2] > cam.dist + 60 || (cam.ground > 0.5 && p[2] > 38)) continue;
    const k = cam.focal / p[2], w = Math.max(18, Math.min(e.isB ? 130 : 70, (e.isB ? e.w * 1.2 : 0.95) * k));
    octx.fillStyle = 'rgba(0,0,0,.65)'; octx.fillRect(p[0] - w / 2 - 1, p[1] - 1, w + 2, 6);
    octx.fillStyle = f > 0.6 ? '#78d08a' : f > 0.3 ? '#e3c04f' : '#e45f4c'; octx.fillRect(p[0] - w / 2, p[1], w * Math.max(0, f), 4);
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
    if (e.kind === 'mine') { if (!expl[e.ty * MW + e.tx]) continue; mctx.fillStyle = '#f2cf4a'; } else if (e.team === 1) { if (e.isB ? !e.seen : !seeEnt(e)) continue; mctx.fillStyle = '#ff4a3a'; } else mctx.fillStyle = G.sel.includes(e) ? '#d8ffe0' : '#5a9aff';
    if (e.isB) mctx.fillRect(e.tx, e.ty, e.w, e.h); else mctx.fillRect(e.x / TS - 0.7, e.y / TS - 0.7, 1.4, 1.4);
  }
  mctx.strokeStyle = '#d3a748'; mctx.lineWidth = 0.6; mctx.strokeRect(0, 0, MW, MH);
  mctx.strokeStyle = '#fff6dc'; mctx.lineWidth = 0.8; mctx.beginPath(); viewQuad().forEach(([x, z], i) => mctx[i ? 'lineTo' : 'moveTo'](x / 2, z / 2)); mctx.closePath(); mctx.stroke();
  for (const p of G.pings) { mctx.strokeStyle = `rgba(255,90,69,${Math.min(1, p.t)})`; mctx.lineWidth = 1.2; mctx.beginPath(); mctx.arc(p.x / TS, p.y / TS, 2 + ((3 - p.t) % 1) * 9, 0, 7); mctx.stroke(); }
}

// ---- boucle ----
export function frame(dt) {
  if (dirtySize) { dirtySize = false; resize(); }
  if (G.state === 'play' && !G.paused) {
    scrollCam(dt);
    acc = Math.min(acc + dt * G.speed, STEP * 6);
    while (acc >= STEP && G.state === 'play') { step(STEP); acc -= STEP; }
  } else if (G.state === 'menu') { cam.yaw += dt * 0.03; cam.zoom = 0.44 + 0.05 * Math.sin(lastT / 9000); }
  const al = acc / STEP;
  updateCam(dt, cv.clientWidth, cv.clientHeight);
  R.render(dt, al, ordPt); overlay(al); drawMini();
  if (G.state === 'play' && (uiT -= dt) <= 0) { uiT = 0.2; refreshUI(false); }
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
function startGame(diff, seed = (Math.random() * 2 ** 31) | 0) {
  const h = createGame(diff, seed), mine = G;
  R.worldReady(); mmDirty = true; acc = 0;
  Object.assign(cam, { x: h.x / 16 + 1, z: h.y / 16 - 1, zoom: coarse ? 0.42 : 0.36, yaw: -Math.PI / 4, look: 0, follow: null }); snapCam(); primeCam();
  for (const o of ['#ovMenu', '#ovEnd', '#ovPause']) $(o).hidden = true;
  G.lastTouch = coarse; resetUI(); $('#bQueue').classList.remove('on'); $('#bQueue').hidden = !coarse; refreshUI(true);
  msg('Envoyez vos paysans à la mine d’or et dans la forêt.');
  // Rattaché à cette partie : le conseil n'apparaît plus dans une partie relancée entre-temps.
  setTimeout(() => { if (G === mine && G.state === 'play') msg('Construisez des fermes pour augmenter le ravitaillement.'); }, 9000);
  store.set('tdb-diff', diff);
}
function menuWorld() {
  createGame('normal', 1234567, 'menu'); G.reveal = true; R.worldReady(); mmDirty = true;
  Object.assign(cam, { x: 20, z: 104, zoom: 0.44, yaw: -Math.PI / 4, look: 0, follow: null }); snapCam(); primeCam(); blankUI();
}
function pause() { if (!G || G.state !== 'play') return; G.paused = true; hideTip(); $('#ovPause').hidden = false; $('#bResume').focus(); }
function resume() { if (!G) return; G.paused = false; $('#ovPause').hidden = true; }
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
function endGame(win) {
  sfx(win ? 'done' : 'alert');
  $('#endT').textContent = win ? 'Victoire' : 'Défaite'; $('#endT').className = win ? 'win' : 'lose';
  $('#endL').textContent = win ? 'Le camp du Clan Écarlate est réduit en cendres. Vos terres sont en paix.' : 'Votre dernier bâtiment est tombé. Le Clan Écarlate règne sur ces terres.';
  const S = G.stats;
  $('#endS').innerHTML = [['Durée', fmt(G.time)], ['Difficulté', G.diff], ['Unités formées', S.made], ['Ennemis éliminés', S.kills], ['Bâtiments ennemis détruits', S.razed], ['Unités perdues', S.lost], ['Or récolté', S.gold], ['Bois récolté', S.wood]].map(([a, b]) => `<span>${a}</span><span>${b}</span>`).join('');
  $('#ovEnd').hidden = false;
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
  segInit('#soundSeg', 'o', '1', (v) => { AU.on = v === '1'; });
  segInit('#fpsSeg', 'f', '0', (v) => ($('#fps').hidden = v === '0'));
  segInit('#qualSeg', 'q', qual, setQual);
  setControls({ pause, resume });
  $('#bStart').addEventListener('click', () => { initAudio(); startGame(chosen); });
  $('#bResume').addEventListener('click', resume);
  $('#bRestart').addEventListener('click', () => startGame(G.diff));
  $('#bAgain').addEventListener('click', () => startGame(G.diff));
  for (const [b, o] of [['#bQuit', '#ovPause'], ['#bMenu', '#ovEnd']]) $(b).addEventListener('click', () => { $(o).hidden = true; menuWorld(); $('#ovMenu').hidden = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && G && G.state === 'play' && !G.paused) pause(); });
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); $('#loadT').textContent = 'La carte graphique a interrompu l’affichage. Rechargez la page.'; $('#load').hidden = false; });
  // Redimensionner vide les canevas : on attend l'image suivante pour éviter un éclair noir.
  new ResizeObserver(() => (dirtySize = true)).observe(cv);
  resize(); menuWorld();
  $('#load').hidden = true;
  const dbg = new URLSearchParams(location.search);
  if (dbg.has('fps')) $('#fps').hidden = false;
  if (dbg.has('debug')) window.__tdb = { get G() { return G; }, R, cam, startGame, step, frame, snapCam, bus, core };
  if (!dbg.has('stop')) requestAnimationFrame((t) => { lastT = t; loop(t); });
}
boot();
