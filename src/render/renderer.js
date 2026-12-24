// Moteur de rendu : instanciation, squelettes cuits, niveaux de détail, ombres, particules.
import { MW, MH, NT, TS, DEF, TREE, WATER, GRASS } from '../config.js';
import { G, terrain, bmap, deck, stump, vis, expl, tIdx, ME, own, foe } from '../sim/state.js';
import { seeEnt, seenBy, lvl } from '../sim/core.js';
import { pendingBuilds } from '../sim/commands.js';
import { program, M4, norm, cross } from './gl.js';
import * as SH from './shaders.js';
import { cam, project } from './camera.js';
import { createTerrain, groundH, walkH, standH, ALT } from './terrain.js';

const FL = 16, MAXI = 9000;
const SUN = norm([-0.6, 0.78, 0.44]);
const HAZE = [0.6, 0.69, 0.76];
const TREES = ['oak', 'beech', 'pine', 'birch'];
export const BH = { hall: 14, farm: 4.2, barracks: 7, depot: 4.6, tower: 10.8, forge: 6.6, workshop: 6, church: 12.1, academy: 8.4, bridge: 1.3, mine: 3.9 };
// Distance parcourue par cycle d'animation (m) : les pieds ne glissent pas.
const STRIDE = { worker: 1.9, soldier: 1.9, archer: 1.9, knight: 3.0, catapult: 2.262, monk: 1.35, militia: 1.9, airship: 5.2 };
const h1 = (n) => { let t = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); t = Math.imul(t ^ (t >>> 12), 0x297a2d39); return ((t ^ (t >>> 15)) >>> 0) / 4294967296; };
const emblem = (team) => (team === 1 ? 1 << 9 : 1 << 8);
// Équipement de la Forge : parties du modèle découvertes à chaque niveau (voir blender/chars.py) et teinte passée au nuanceur.
const GEAR = { soldier: 1, archer: 1, knight: 1 };
export function gearOf(kind, arm, wep) {
  if (!GEAR[kind]) return [0, 0];
  let m = 0;
  for (let t = 1; t <= 5; t++) if (arm >= t) m |= 1 << (9 + t);
  for (const [b, t] of [[15, 1], [16, 2], [17, 4], [18, 5]]) if (wep >= t) m |= 1 << b;
  if (kind === 'knight') m |= 1 << (arm >= 2 ? 19 : 20);
  return [m, 10 * (arm + 8 * wep)];
}
// Travée de pont : garde-corps du côté de l'eau libre, rampe du côté de la terre (parties 10 à 17 du modèle).
function spanMask(tx, ty) {
  let m = 0;
  [[0, 1], [1, 0], [0, -1], [-1, 0]].forEach(([a, b], k) => {
    const i = tIdx(Math.max(0, Math.min(MW - 1, tx + a)), Math.max(0, Math.min(MH - 1, ty + b))), o = G.byId.get(bmap[i]);
    if (deck[i] || o?.kind === 'bridge' || G.plans.some((p) => p.kind === 'bridge' && p.team === ME && p.tx === tx + a && p.ty === ty + b)) return;
    m |= 1 << (terrain[i] === GRASS && !o ? 14 + k : 10 + k);
  });
  return m;
}
const gear = (kind, team) => gearOf(kind, lvl(team, 'upArm'), lvl(team, 'upAtk'));

export function createRenderer(canvas, pack) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', stencil: true });
  if (!gl) return null;
  gl.getExtension('EXT_color_buffer_float');
  const { meta } = pack;
  const P = {
    obj: program(gl, SH.objVS(false, false), SH.objFS), skin: program(gl, SH.objVS(true, false), SH.objFS),
    objD: program(gl, SH.objVS(false, true), SH.depthFS), skinD: program(gl, SH.objVS(true, true), SH.depthFS),
    terr: program(gl, SH.terrVS(false), SH.terrFS), water: program(gl, SH.waterVS, SH.waterFS), sky: program(gl, SH.skyVS, SH.skyFS),
    ghost: program(gl, SH.objVS(true, false), SH.silFS),
    dec: program(gl, SH.decVS, SH.decFS), par: program(gl, SH.parVS, SH.parFS),
  };
  // ---- maillages ----
  const vb = gl.createBuffer(), ib = gl.createBuffer(), inst = gl.createBuffer(), va = gl.createVertexArray(), va2 = gl.createVertexArray(), va0 = gl.createVertexArray();
  gl.bindVertexArray(va);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, pack.idx, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.bufferData(gl.ARRAY_BUFFER, pack.verts, gl.STATIC_DRAW);
  gl.vertexAttribPointer(0, 4, gl.SHORT, true, 24, 0); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 24, 8);
  gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 24, 12); gl.vertexAttribIPointer(3, 4, gl.UNSIGNED_BYTE, 24, 16); gl.vertexAttribIPointer(4, 4, gl.UNSIGNED_BYTE, 24, 20);
  for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i);
  const idata = new Float32Array(MAXI * FL);
  gl.bindBuffer(gl.ARRAY_BUFFER, inst);
  gl.bufferData(gl.ARRAY_BUFFER, idata.byteLength, gl.STREAM_DRAW);
  for (const v of [va, va2]) {
    gl.bindVertexArray(v);
    for (let i = 5; i < 9; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); }
  }
  const instAt = (off) => { for (let i = 0; i < 4; i++) gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, FL * 4, off * FL * 4 + i * 16); };
  // ---- matrices d'os ----
  const anim = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, anim);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 192, meta.animRows, 0, gl.RGBA, gl.HALF_FLOAT, pack.anim);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  // ---- brouillard de guerre ----
  const fogT = gl.createTexture(), fogD = new Uint8Array(NT * 2), fogV = new Float32Array(NT * 2);
  gl.bindTexture(gl.TEXTURE_2D, fogT);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, MW, MH, 0, gl.RG, gl.UNSIGNED_BYTE, fogD);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  // ---- ombres ----
  const shT = gl.createTexture(), shF = gl.createFramebuffer();
  let shN = 0;
  function shadowSize(n) {
    if (n === shN) return;
    shN = n;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, n, n, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shF);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shT, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  shadowSize(2048);
  const T = createTerrain(gl);

  // ---- files d'instances ----
  let n = 0;
  const lists = new Map(); // clé maillage/niveau -> tableau d'instances
  const pool = [];
  function push(mesh, lod, skin, x, y, z, yaw, sc, team, mask, seed, a0, a1, a2, a3, b0, b1, b2, b3) {
    const L = meta.meshes[mesh], l = Math.min(lod, L.length - 1), key = mesh + l;
    let q = lists.get(key);
    if (!q) lists.set(key, (q = { m: L[l], mesh, skin, d: [] }));
    q.d.push(x, y, z, yaw, sc, team, mask, seed, a0, a1, a2, a3, b0, b1, b2, b3);
  }
  // only : 'b' bâtiments, 's' autre décor fixe, 'u' unités
  const cls = (q) => (q.skin ? 'u' : BH[q.mesh] || q.mesh.startsWith('scaf') ? 'b' : 's');
  function drawLists(set, prog, progSkin, extra, only) {
    for (const skin of [false, true]) {
      const pr = skin ? progSkin : prog;
      let bound = false;
      for (const q of set.values()) {
        if (q.skin !== skin || !q.d.length || (only && cls(q) !== only)) continue;
        if (!bound) {
          gl.useProgram(pr.p); common(pr); extra && extra(pr);
          if (skin) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, anim); gl.uniform1i(pr.u.uAnim, 2); }
          bound = true;
        }
        gl.uniform4f(pr.u.uMesh, q.m.c[0], q.m.c[1], q.m.c[2], q.m.s);
        if (pr.u.uRound) gl.uniform1f(pr.u.uRound, q.mesh === 'tower' ? 1 : 0);
        for (let o = 0; o < q.d.length; o += FL * 4096) {
          const part = q.d.length > FL * 4096 ? q.d.slice(o, o + FL * 4096) : q.d, c = part.length / FL;
          if (n + c > MAXI) { gl.bufferData(gl.ARRAY_BUFFER, idata.byteLength, gl.STREAM_DRAW); n = 0; }
          idata.set(part, 0);
          gl.bufferSubData(gl.ARRAY_BUFFER, n * FL * 4, idata, 0, part.length);
          instAt(n);
          gl.drawElementsInstanced(gl.TRIANGLES, q.m.count, gl.UNSIGNED_INT, q.m.first * 4, c);
          n += c;
          st.tris += (q.m.count / 3) * c; st.calls++;
        }
      }
    }
  }
  const st = { tris: 0, calls: 0, frame: 0 };
  let time = 0, lvp = M4.ortho(1, 1, 0, 1), fogOn = 1, shOn = 1;
  function common(p) {
    const u = p.u;
    u.uVP && gl.uniformMatrix4fv(u.uVP, false, cam.vp);
    u.uLVP && gl.uniformMatrix4fv(u.uLVP, false, lvp);
    u.uIVP && gl.uniformMatrix4fv(u.uIVP, false, cam.ivp);
    u.uEye && gl.uniform3fv(u.uEye, cam.eye);
    u.uTime && gl.uniform1f(u.uTime, time);
    u.uSun && gl.uniform3fv(u.uSun, SUN);
    u.uGround && gl.uniform1f(u.uGround, cam.ground);
    u.uHaze && gl.uniform3fv(u.uHaze, HAZE);
    u.uHazeD && gl.uniform1f(u.uHazeD, 95);
    u.uFogOn && gl.uniform1f(u.uFogOn, fogOn);
    u.uShOn && gl.uniform1f(u.uShOn, shOn);
    u.uTint && gl.uniform4f(u.uTint, 0, 0, 0, 0);
    u.uAlpha && gl.uniform1f(u.uAlpha, 1);
    if (u.uShadow) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shOn ? shT : shT); gl.uniform1i(u.uShadow, 0); }
    if (u.uFog) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fogT); gl.uniform1i(u.uFog, 1); }
    if (u.uH) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, T.tex); gl.uniform1i(u.uH, 3); }
  }

  // ---- décor semé sur la carte ----
  let trees = [], props = [];
  const treeAt = new Map();
  function scatter() {
    trees = []; props = []; treeAt.clear();
    const add = (x, z, i, s) => { const k = h1(i * 7 + 3), kind = TREES[k < 0.36 ? 0 : k < 0.6 ? 1 : k < 0.84 ? 2 : 3]; trees.push({ i, x, z, y: groundH(x, z) - 0.05, k: kind, s, yaw: h1(i * 13) * 6.28, seed: h1(i * 5 + 1) }); };
    for (let i = 0; i < NT; i++) {
      const x = i % MW, y = (i / MW) | 0, a = h1(i * 3 + 11), b = h1(i * 3 + 12), c = h1(i * 3 + 13);
      if (terrain[i] === TREE) { treeAt.set(i, trees.length); add(x * 2 + 1 + (a - 0.5) * 0.9, y * 2 + 1 + (b - 0.5) * 0.9, i, 0.82 + c * 0.4); }
      if (terrain[i] === WATER || bmap[i]) continue;
      const wx = x * 2 + 0.2 + a * 1.6, wz = y * 2 + 0.2 + b * 1.6;
      const nb = (t) => [1, -1, MW, -MW].some((d) => terrain[i + d] === t);
      if (terrain[i] === GRASS && c < 0.22 && nb(TREE)) props.push({ i, m: 'bush', x: wx, z: wz, s: 0.7 + a * 0.6 });
      else if (terrain[i] === GRASS && nb(WATER) && c < 0.4) props.push({ i, m: c < 0.2 ? 'rockA' : 'rockB', x: wx, z: wz, s: 0.6 + b * 0.7 });
      else if (terrain[i] === GRASS && c > 0.985) props.push({ i, m: 'rockB', x: wx, z: wz, s: 0.6 + b * 0.8 });
    }
    // lisière hors carte
    for (let k = 0; k < 900; k++) {
      const a = h1(k * 9 + 500), b = h1(k * 9 + 501), side = k % 4, d = 1 + b * 9;
      const [x, z] = side === 0 ? [a * 148 - 10, -d] : side === 1 ? [a * 148 - 10, MH * 2 + d] : side === 2 ? [-d, a * 148 - 10] : [MW * 2 + d, a * 148 - 10];
      add(x, z, 100000 + k, 0.85 + h1(k) * 0.45);
      trees[trees.length - 1].y = 0.09 * d - 0.15;
    }
    for (const p of props) { p.y = groundH(p.x, p.z); p.yaw = h1(p.i * 17) * 6.28; }
  }
  // ---- particules ----
  const parts = [];
  const rnd = (a) => (Math.random() - 0.5) * 2 * a;
  function spawn(k, x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, gr = 0) {
    if (parts.length < 1400) parts.push({ k, x, y, z, vx, vy, vz, life, max: life, s0, s1, r, g, b, a, gr, rot: Math.random() * 6, seed: Math.random() });
  }
  const dust = (x, z, c, s) => { const y = groundH(x, z); for (let i = 0; i < c; i++) spawn(0, x + rnd(s), y + 0.15 + Math.random() * s * 0.6, z + rnd(s), rnd(0.9), 0.3 + Math.random() * 0.8, rnd(0.9), 1.1 + Math.random() * 1.2, 0.25 * s, 0.9 * s, 0.62, 0.54, 0.42, 0.5); };
  const nearCam = (x, z) => Math.hypot(x - cam.cx, z - cam.cz) < cam.view * 1.6 + 30;
  function fx(t, px, py, e) {
    const x = px / 16, z = py / 16;
    if (!nearCam(x, z)) return;
    const y = groundH(x, z);
    if (t === 'spark') { if (e && !e.isB) for (let i = 0; i < 5; i++) spawn(2, x + rnd(0.2), y + 1.1, z + rnd(0.2), rnd(1.6), 1 + Math.random() * 1.6, rnd(1.6), 0.35, 0.028, 0.015, 1, 0.8, 0.45, 1, 7); else dust(x, z, 2, 0.5); }
    else if (t === 'impact') { dust(x, z, 12, 0.8); for (let i = 0; i < 16; i++) spawn(2, x, y + 0.2, z, rnd(3.4), 2 + Math.random() * 3.5, rnd(3.4), 0.9, 0.07, 0.05, 0.42, 0.36, 0.28, 1, 9.8); }
    else if (t === 'collapse') { for (let i = 0; i < e.w * 14; i++) dust(x + rnd(e.w * 0.8), z + rnd(e.w * 0.8), 1, 1.4); for (let i = 0; i < 24; i++) spawn(1, x + rnd(e.w * 0.7), y + 1, z + rnd(e.w * 0.7), rnd(1), 1.5 + Math.random() * 2, rnd(1), 0.9, 0.5, 0.1, 1, 0.45, 0.12, 0.8); }
    else if (t === 'fire') { const s = e.w * 0.7, a = x + rnd(s), b = z + rnd(s), h = y + BH[e.kind] * (0.35 + Math.random() * 0.25); spawn(1, a, h, b, rnd(0.2), 1.3, rnd(0.2), 0.8, 0.45, 0.08, 1, 0.42, 0.1, 0.85); spawn(0, a, h + 0.5, b, 0.4 + rnd(0.2), 1.1, rnd(0.2), 2.6, 0.4, 1.5, 0.12, 0.11, 0.1, 0.5); }
    else if (t === 'smoke') { const c = { forge: [1.95, 6.4, -1.8], hall: [2.7, 7.4, -1.9], barracks: [1.9, 6.7, -1.95] }[e.kind]; if (c) spawn(0, x + c[0] + rnd(0.15), y + c[1], z + c[2] + rnd(0.15), 0.35, 0.9, rnd(0.12), 4, 0.22, 1.25, 0.55, 0.53, 0.5, 0.34); }
    else if (t === 'splash') for (let i = 0; i < 40; i++) { const k = i % 3; spawn(k ? 0 : 2, x + rnd(0.9), 0, z + rnd(0.9), rnd(1.8), 1.5 + Math.random() * 3, rnd(1.8), 0.9, k ? 0.25 : 0.06, k ? 0.8 : 0.05, k ? 0.75 : 0.5, k ? 0.85 : 0.36, k ? 0.9 : 0.22, k ? 0.45 : 1, 9); }
    else if (t === 'burst') for (let i = 0; i < 18; i++) spawn(i % 2 ? 0 : 2, x + rnd(0.6), ALT + 2 + rnd(0.6), z + rnd(0.6), rnd(3), rnd(2.5), rnd(3), 0.9, i % 2 ? 0.4 : 0.07, i % 2 ? 1.3 : 0.05, 0.5, 0.44, 0.36, i % 2 ? 0.5 : 1, i % 2 ? 0 : 9);
    else if (t === 'heal') for (let i = 0; i < 5; i++) spawn(1, x + rnd(0.45), y + 0.3 + Math.random(), z + rnd(0.45), rnd(0.12), 0.9 + Math.random() * 0.5, rnd(0.12), 0.9, 0.10, 0.03, 1, 0.80, 0.30, 0.9);
    else if (t === 'conv') for (let i = 0; i < 6; i++) { const a = Math.random() * 6.28; spawn(1, x + Math.cos(a) * 0.9, y + 0.2 + Math.random() * 1.4, z + Math.sin(a) * 0.9, -Math.cos(a) * 0.9, 0.5, -Math.sin(a) * 0.9, 0.9, 0.13, 0.04, 0.62, 0.30, 1, 0.9); }
    else if (t === 'defect') for (let i = 0; i < 34; i++) { const a = Math.random() * 6.28, v = 1 + Math.random() * 1.8; spawn(1, x, y + 1, z, Math.cos(a) * v, 1 + Math.random() * 2, Math.sin(a) * v, 1.1, 0.16, 0.04, i % 2 ? 1 : 0.75, i % 2 ? 0.86 : 0.5, i % 2 ? 0.45 : 1, 1, 2); }
    else if (t === 'chips') for (let i = 0; i < 6; i++) spawn(2, x, y + 0.9, z, rnd(1.6), 1.2 + Math.random() * 1.4, rnd(1.6), 0.6, 0.035, 0.03, 0.78, 0.58, 0.34, 1, 9);
  }
  // ---- état d'animation par entité ----
  const A = new Map();
  const variant = (e) => {
    const r = h1(e.id * 31 + 7); let m = emblem(e.team);
    if (e.kind === 'worker') m |= r < 0.5 ? 1 << 5 : r < 0.75 ? 1 << 6 : 0;
    if (e.kind === 'militia') m |= r < 0.6 ? 1 << 5 : 1 << 6;
    if (e.kind === 'soldier') m |= r < 0.6 ? 1 << 5 : 1 << 6;
    if (e.kind === 'archer') m |= r < 0.55 || lvl(e.team, 'upArm') >= 2 ? 1 << 5 : 1 << 6; // le chapeau à plume laisse place au casque
    if (h1(e.id * 17 + 5) < 0.55) m |= 1 << 7;
    return m;
  };
  const angd = (a, b) => { let d = (b - a) % 6.28319; if (d > 3.14159) d -= 6.28319; if (d < -3.14159) d += 6.28319; return d; };
  function unitPose(e, dt, al) {
    let a = A.get(e.id);
    if (!a) A.set(e.id, (a = { yaw: Math.PI / 2 - e.dir, clip: 'idle', t: h1(e.id) * 3, prev: 0, bl: 0, mask: 0, tier: 0, gk: -1, seen: 0, mv: 0, pw: 0 }));
    const gk = e.team * 64 + lvl(e.team, 'upArm') * 8 + lvl(e.team, 'upAtk');
    if (a.gk !== gk) { a.gk = gk; const g = gear(e.kind, e.team); a.mask = variant(e) | g[0]; a.tier = g[1]; }
    a.seen = st.frame;
    a.yaw += angd(a.yaw, Math.PI / 2 - e.dir) * (1 - Math.exp(-dt * 11));
    const rig = meta.rigs[e.kind], d = DEF[e.kind];
    a.mv = e.moving ? 0.12 : a.mv - dt; // lisse les arrêts d'un pas
    const since = G.time - e.atkAt, fight = since < d.cd * 1.15 && a.mv <= 0;
    let c = 'idle';
    if (fight) c = 'attack';
    else if (a.mv > 0) c = e.carry ? 'carry' : 'run';
    else if (e.working) c = e.kind === 'monk' ? 'cast' : e.order.t === 'build' ? 'hammer' : 'chop';
    if (!rig.clips[c]) c = c === 'carry' ? 'run' : 'idle';
    const C = rig.clips[c];
    if (c !== a.clip) { a.prev = a.row || C.f; a.bl = 1; a.clip = c; a.t = c === 'chop' || c === 'hammer' ? h1(e.id) : a.t; }
    a.bl = Math.max(0, a.bl - dt / 0.16);
    let ph;
    if (c === 'attack') ph = Math.min(0.999, Math.max(0, since / Math.max(d.cd, 0.01)));
    else if (c === 'run' || c === 'carry') { ph = ((e.dist - (1 - al) * Math.hypot(e.x - e.px, e.y - e.py)) / 16 / STRIDE[e.kind] + h1(e.id)) % 1; }
    else { a.t += (dt * (G.paused ? 0 : 1)) / (c === 'idle' ? 3.6 : c === 'cast' ? 1.9 : 1.15); const o = a.pw; ph = a.t % 1; if (c === 'chop' && o < 0.56 && ph >= 0.56) { fx('chips', e.x + Math.cos(e.dir) * 9, e.y + Math.sin(e.dir) * 9); } a.pw = ph; }
    const f = Math.max(0, ph) * C.n, i = f | 0;
    a.row = C.f + (i % C.n);
    a.r1 = C.f + ((i + 1) % C.n);
    a.fr = f - i;
    let m = a.mask;
    if (e.kind === 'worker') { if (c === 'chop' || (c === 'attack')) m |= 1 << 1; if (c === 'hammer') m |= 1 << 2; if (e.carry) m |= e.carry.t === 'g' ? 1 << 4 : 1 << 3; }
    if (e.kind === 'catapult' && (c !== 'attack' || ph > 0.8)) m |= 1 << 1;
    a.m = m;
    return a;
  }
  // ---- élimination hors champ ----
  const fr = new Float32Array(24);
  function frustum(m) {
    for (let i = 0; i < 6; i++) { const s = i & 1 ? -1 : 1, r = i >> 1; let l = 0; for (let k = 0; k < 4; k++) fr[i * 4 + k] = m[k * 4 + 3] + s * m[k * 4 + r]; l = Math.hypot(fr[i * 4], fr[i * 4 + 1], fr[i * 4 + 2]); for (let k = 0; k < 4; k++) fr[i * 4 + k] /= l; }
  }
  const inV = (x, y, z, r) => { for (let i = 0; i < 24; i += 4) if (fr[i] * x + fr[i + 1] * y + fr[i + 2] * z + fr[i + 3] < -r) return false; return true; };
  // ---- herbe proche ----
  let gx = 1e9, gz = 1e9, gq = -1, grass = [];
  function buildGrass(R, dens) {
    const cx = cam.cx + cam.dir[0] * R * 0.55 * cam.ground, cz = cam.cz + cam.dir[2] * R * 0.55 * cam.ground;
    if (Math.hypot(cx - gx, cz - gz) < R * 0.12 && gq === dens) return;
    gx = cx; gz = cz; gq = dens; grass = [];
    for (let y = Math.max(0, ((cz - R) / 2) | 0); y <= Math.min(MH - 1, (cz + R) / 2); y++)
      for (let x = Math.max(0, ((cx - R) / 2) | 0); x <= Math.min(MW - 1, (cx + R) / 2); x++) {
        const i = tIdx(x, y);
        if (terrain[i] === WATER || bmap[i]) continue;
        const d = Math.hypot(x * 2 + 1 - cx, y * 2 + 1 - cz);
        if (d > R) continue;
        const nn = Math.round(dens * (1 - d / R) ** 0.6 * (terrain[i] === TREE ? 0.45 : 1));
        for (let k = 0; k < nn; k++) {
          const s = i * 64 + k, wx = x * 2 + h1(s) * 2, wz = y * 2 + h1(s + 9e5) * 2, q = h1(s + 5e5), h = groundH(wx, wz);
          if (h < -0.2 || T.dirtAt(wx, wz) > 0.5 + q * 0.3) continue;
          grass.push(q < 0.025 ? 'poppy' : q < 0.045 ? 'bleuet' : q < 0.26 ? 'grassB' : 'grass', wx, h, wz, q * 70, 0.55 + h1(s + 7e5) * 0.6);
        }
      }
  }

  const colLists = () => { lists.clear(); return lists; };
  const ZERO = [0, 0, 0, 0];
  /** Remplit les listes. vue : 0 couleur, 1 ombre. */
  function gather(dt, al, shadowPass) {
    const ppmAt = (x, y, z) => cam.focal / Math.max(0.5, (x - cam.eye[0]) * cam.dir[0] + (y - cam.eye[1]) * cam.dir[1] + (z - cam.eye[2]) * cam.dir[2]);
    const up = shadowPass ? 1 : 0;
    for (const t of trees) {
      if (t.i < NT && terrain[t.i] !== TREE) continue;
      if (!inV(t.x, t.y + 2.8, t.z, 3.6)) continue;
      if (t.i < NT && !expl[t.i] && !G.reveal) continue;
      const p = ppmAt(t.x, t.y + 2, t.z), l = Math.min(2, (p > (cam.ground > 0.3 ? 27 : 62) * lodK ? 0 : p > 13 * lodK ? 1 : 2) + up);
      push(t.k + l, 0, false, t.x, t.y, t.z, t.yaw, t.s, 2, 0, t.seed, 0, 0, 0, 0, 0, 0, 1e4, 1);
    }
    for (const e of G.ents) {
      if (e.dead || e.inside) continue;
      if (e.isB) {
        const x = e.x / 16, z = e.y / 16, y = standH(e, x, z), H = BH[e.kind];
        if (foe(e) && !seenBy(e)) continue;
        if (e.kind === 'mine' && !expl[tIdx(e.tx, e.ty)]) continue;
        if (!inV(x, y + H / 2, z, H * 0.5 + e.w)) continue;
        const l = (ppmAt(x, y + 2, z) > 46 * lodK ? 0 : 1) + up, m = e.kind === 'bridge' ? spanMask(e.tx, e.ty) : emblem(e.team), full = e.done || e.kind === 'mine';
        push(e.kind, l, false, x, y, z, 0, 1, e.team, m, h1(e.id), 0, 0, 0, e.flash * 8, 0, 0, full ? 1e4 : 0.05 + H * e.prog, 1);
        if (!full && e.w > 1) push('scaf' + e.w, l, false, x, y, z, 0, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 1e4, 1);
        continue;
      }
      if (foe(e) && !seeEnt(e)) continue;
      const x = (e.px + (e.x - e.px) * al) / 16, z = (e.py + (e.y - e.py) * al) / 16, air = DEF[e.kind].air, y = standH(e, x, z) + (air ? 0.35 * Math.sin(time * 0.9 + e.id) : 0);
      if (!inV(x, y + (air ? 2.5 : 1), z, air ? 6 : 2.6)) { continue; }
      const a = shadowPass ? A.get(e.id) || unitPose(e, 0, al) : unitPose(e, dt, al), p = ppmAt(x, y + 1, z);
      const l = (p > 95 * lodK ? 0 : p > 15 * lodK ? 1 : 2) + up;
      push(e.kind, l, true, x, y, z, a.yaw, 1.04 + h1(e.id * 3) * 0.06, e.team, a.m, h1(e.id * 11), a.row, a.r1, a.fr, Math.min(9, e.flash * 8) + a.tier, a.prev, a.bl, 1e4, 1);
    }
    for (const d of G.decals) {
      const x = d.x / 16, z = d.y / 16, fall = d.k === 'corpse' && DEF[d.kind].air ? ALT * Math.max(0, 1 - ((G.time - d.at) / 1.15) ** 2) : 0, y = Math.max(-0.2, walkH(x, z)) + fall;
      if (!inV(x, y + 1, z, 8) || (!vis[tIdx((d.x / TS) | 0, (d.y / TS) | 0)] && !expl[tIdx((d.x / TS) | 0, (d.y / TS) | 0)])) continue;
      if (d.k === 'rubble') { push('rubble', up, false, x, y - Math.max(0, 1 - d.t / 5) * 0.8, z, h1(d.id) * 6, d.w / 3, d.team, 0, h1(d.id), 0, 0, 0, 0, 0, 0, 1e4, 1); continue; }
      if (d.team !== ME && !vis[tIdx((d.x / TS) | 0, (d.y / TS) | 0)]) continue;
      const C = meta.rigs[d.kind].clips.die, f = Math.min(C.n - 1.001, ((G.time - d.at) / (DEF[d.kind].air ? 1.4 : 0.95)) * C.n), r = C.f + (f | 0);
      const g = gear(d.kind, d.team);
      push(d.kind, ppmAt(x, y, z) > 95 * lodK ? 0 : 1, true, x, y - Math.max(0, 1 - d.t / 3) * 0.5, z, Math.PI / 2 - d.dir, 1.06, d.team, variant({ id: d.id, kind: d.kind, team: d.team }) | g[0], h1(d.id * 11), r, r + 1, f % 1, g[1], 0, 0, 1e4, 1);
    }
    for (const p of G.proj) {
      const f = Math.min(1, (p.t + al / 30) / p.T), sx = p.sx / 16, sz = p.sy / 16, tx = p.tx / 16, tz = p.ty / 16, src = p.att, stone = p.k === 'stone';
      const h0 = src && src.isB ? 7 : stone ? 2.2 : 1.5, h1_ = p.air ? ALT + 1.6 : p.tgt && p.tgt.low ? 0.2 : p.tgt && p.tgt.isB ? 1.6 : 1.1, D = Math.hypot(tx - sx, tz - sz), arc = stone ? Math.min(6.5, D * 0.42) : Math.min(1.1, D * 0.06);
      const x = sx + (tx - sx) * f, z = sz + (tz - sz) * f, y = groundH(x, z) + h0 + (h1_ - h0) * f + Math.sin(f * Math.PI) * arc;
      const pitch = -Math.atan2(h1_ - h0 + Math.cos(f * Math.PI) * Math.PI * arc, D), yaw = Math.atan2(tx - sx, tz - sz);
      if (p.fire && !shadowPass) { if (Math.random() < 0.7 && !G.paused) spawn(1, x, y, z, rnd(0.2), 0.4, rnd(0.2), 0.45, stone ? 0.42 : 0.17, 0.04, 1, 0.45, 0.1, 0.8); if (stone && Math.random() < 0.4) spawn(0, x, y, z, 0.2, 0.5, rnd(0.2), 1.1, 0.25, 0.7, 0.14, 0.13, 0.12, 0.4); }
      push(stone ? 'boulder' : p.fire ? 'fireArrow' : 'arrow', 0, false, x, y, z, yaw, stone ? 1.2 : 1.15, 2, 0, 0, stone ? f * 9 : pitch, 0, 0, 0, 0, 0, 1e4, 1);
    }
    if (shadowPass) return;
    for (const p of props) if ((expl[p.i] || G.reveal) && terrain[p.i] !== WATER && !bmap[p.i] && inV(p.x, p.y + 0.4, p.z, 1)) push(p.m, ppmAt(p.x, p.y, p.z) > 40 ? 0 : 1, false, p.x, p.y - 0.03, p.z, p.yaw, p.s, 2, 0, p.s, 0, 0, 0, 0, 0, 0, 1e4, 1);
    for (const t of trees) if (t.i < NT && terrain[t.i] === GRASS && stump[t.i] && !bmap[t.i] && inV(t.x, t.y, t.z, 1)) push('stump', 0, false, t.x, t.y + 0.05, t.z, t.yaw, t.s, 2, 0, 0, 0, 0, 0, 0, 0, 0, 1e4, 1);
    if (cam.view < 34 && Q.grass) {
      buildGrass(cam.ground > 0.4 ? 20 : 26, Math.round(cam.view < 6 ? 30 : cam.view < 14 ? 18 : 7));
      const hide = Math.min(1, (34 - cam.view) / 8);
      for (let i = 0; i < grass.length; i += 6) if (inV(grass[i + 1], grass[i + 2], grass[i + 3], 0.6)) push(grass[i], 0, false, grass[i + 1], grass[i + 2], grass[i + 3], grass[i + 4], grass[i + 5] * hide, 2, 0, grass[i + 4] % 1, 0, 0, 0, 0, 0, 0, 1e4, 1);
    }
    for (const b of G.sel) if (!b.dead && b.isB && own(b) && b.rally) { const x = b.rally.x / 16, z = b.rally.y / 16; push('rally', 0, false, x, groundH(x, z), z, 0.6, 1, ME, emblem(ME), 0, 0, 0, 0, 0, 0, 0, 1e4, 1); }
  }

  // ---- décalques ----
  const dd = [];
  const dec = (k, px, py, rx, ry, col, a, rot = 0, lift = 0) => dd.push(px / 16, py / 16, rx, ry, col[0], col[1], col[2], a, k, 0, rot, lift, 0, 0, 0, 0);
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const GOOD = [0.45, 0.95, 0.55], BAD = [1, 0.36, 0.26], OR = [0.95, 0.78, 0.36];
  function dots(x0, y0, x1, y1, c) { const L = Math.hypot(x1 - x0, y1 - y0), k = Math.min(90, Math.ceil(L / 14)), o = (time * 0.9) % 1; for (let i = 0; i < k; i++) { const t = (i + o) / k; dec(3, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 0.1, 0.1, c, 0.85); } }
  function decals(al, ordPt) {
    dd.length = 0;
    for (const e of G.sel) {
      if (e.dead || e.inside) continue;
      const c = own(e) ? GOOD : foe(e) ? BAD : OR;
      if (e.isB) dec(1, e.x, e.y, e.w + 0.25, e.h + 0.25, c, 1);
      else { const X = e.px + (e.x - e.px) * al, Y = e.py + (e.y - e.py) * al, r = e.r / 16 + (e.kind === 'knight' || e.kind === 'catapult' ? 0.65 : e.kind === 'airship' ? 1.6 : 0.12); dec(0, X, Y, r, r, c, 1, 0, DEF[e.kind].air ? ALT - 0.3 : Math.max(0, walkH(X / 16, Y / 16) - Math.max(-0.22, groundH(X / 16, Y / 16)))); }
      if (own(e) && !e.isB && e.oq.length) { let x = e.x, y = e.y; for (const o of [e.order, ...e.oq]) { const q = ordPt(o); if (!q) continue; const k = rgb(q[2]); dots(x, y, q[0], q[1], k); dec(0, q[0], q[1], 0.28, 0.28, k, 1); x = q[0]; y = q[1]; } }
      if (own(e) && e.isB && e.rally) dots(e.x, e.y, e.rally.x, e.rally.y, OR);
    }
    for (const m of G.marks) dec(0, m.x, m.y, 0.3 + m.t * 1.5, 0.3 + m.t * 1.5, rgb(m.c), Math.min(1, m.t / 0.4));
    const M = G.mode;
    if (M && M.t === 'place') { const d = DEF[M.kind]; for (let y = M.ty; y < M.ty + d.h; y++) for (let x = M.tx; x < M.tx + d.w; x++) { const br = M.kind === 'bridge', ok = br ? M.ok : x > 0 && y > 0 && x < MW - 1 && y < MH - 1 && terrain[tIdx(x, y)] === GRASS && !bmap[tIdx(x, y)] && expl[tIdx(x, y)]; dec(2, (x + 0.5) * TS, (y + 0.5) * TS, 0.97, 0.97, ok ? GOOD : BAD, 0.75, 0, br ? 0.35 : 0.06); } }
    return dd.length / FL;
  }

  let lodK = 1;
  const Q = { grass: true, shadow: 2048 };
  let lastVis = -1;
  function fogUpdate(dt) {
    const k = 1 - Math.exp(-dt * 5);
    for (let i = 0; i < NT; i++) { const a = vis[i] ? 255 : 0, b = expl[i] ? 255 : 0; fogV[i * 2] += (a - fogV[i * 2]) * k; fogV[i * 2 + 1] += (b - fogV[i * 2 + 1]) * k; fogD[i * 2] = fogV[i * 2] + 0.5; fogD[i * 2 + 1] = fogV[i * 2 + 1] + 0.5; }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fogT); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MW, MH, gl.RG, gl.UNSIGNED_BYTE, fogD);
  }
  function lightMatrix() {
    const g = cam.ground, R = Math.min(75, Math.max(7, cam.view * (0.95 + 0.25 * Math.max(1, cam.W / cam.H)) * (1 - g) + 26 * g));
    const c = [cam.cx + cam.dir[0] * R * 0.62 * g, 0, cam.cz + cam.dir[2] * R * 0.62 * g];
    const V = M4.look([0, 0, 0], SUN, [0, 1, 0]), tx = (2 * R) / shN;
    // centre calé sur la grille de texels : les ombres ne scintillent pas pendant les déplacements
    let x = V[0] * c[0] + V[4] * c[1] + V[8] * c[2], y = V[1] * c[0] + V[5] * c[1] + V[9] * c[2], z = V[2] * c[0] + V[6] * c[1] + V[10] * c[2];
    x = Math.round(x / tx) * tx; y = Math.round(y / tx) * tx;
    V[12] = -x; V[13] = -y; V[14] = -z;
    lvp = M4.mul(M4.ortho(R, R, -R - 25, R + 25), V);
  }

  function particles(dt) {
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life -= dt; if (p.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; } p.vy -= p.gr * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.gr && p.y < groundH(p.x, p.z) + 0.02) { p.y = groundH(p.x, p.z) + 0.02; p.vx *= 0.5; p.vz *= 0.5; p.vy = 0; } }
    const L = [...parts].sort((a, b) => (b.x - a.x) * cam.dir[0] + (b.y - a.y) * cam.dir[1] + (b.z - a.z) * cam.dir[2]), o = new Float32Array(L.length * FL);
    L.forEach((p, i) => { const f = 1 - p.life / p.max; o.set([p.x, p.y, p.z, p.s0 + (p.s1 - p.s0) * f, p.r, p.g, p.b, p.a * Math.min(1, (1 - f) * 2) * Math.min(1, f * 8 + 0.2), p.k, p.rot + f * p.seed, p.seed, 0, 0, 0, 0, 0], i * FL); });
    return o;
  }
  function quads(pr, arr, cnt) {
    if (!cnt) return;
    gl.useProgram(pr.p); common(pr);
    if (pr.u.uR) { gl.uniform3fv(pr.u.uR, cam.right); gl.uniform3fv(pr.u.uU, cam.up); }
    gl.bindVertexArray(va2); gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    for (let o = 0; o < cnt; o += 2000) {
      const c = Math.min(2000, cnt - o);
      if (n + c > MAXI) { gl.bufferData(gl.ARRAY_BUFFER, idata.byteLength, gl.STREAM_DRAW); n = 0; }
      idata.set(o || cnt > 2000 ? arr.slice(o * FL, (o + c) * FL) : arr, 0);
      gl.bufferSubData(gl.ARRAY_BUFFER, n * FL * 4, idata, 0, c * FL);
      instAt(n);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, c);
      n += c;
    }
  }

  function render(dt, al, ordPt) {
    time += dt; st.frame++; st.tris = st.calls = 0;
    fogOn = G.reveal ? 0 : 1;
    fogUpdate(dt);
    n = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, idata.byteLength, gl.STREAM_DRAW);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    // Passe d'ombre
    shOn = Q.shadow ? 1 : 0;
    if (shOn) {
      lightMatrix(); frustum(lvp); colLists(); gather(0, al, true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shF); gl.viewport(0, 0, shN, shN); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      drawLists(lists, P.objD, P.skinD);
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    st.shTris = st.tris;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.025, 0.032, 0.036, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    frustum(cam.vp); colLists(); gather(dt, al, false);
    gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    // Le pochoir retient les pixels où un bâtiment est au premier plan (1), le reste du décor l'efface (0).
    gl.enable(gl.STENCIL_TEST); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.stencilFunc(gl.ALWAYS, 1, 255); drawLists(lists, P.obj, P.skin, null, 'b');
    gl.stencilFunc(gl.ALWAYS, 0, 255); drawLists(lists, P.obj, P.skin, null, 's');
    // Relief
    gl.useProgram(P.terr.p); common(P.terr); gl.bindVertexArray(T.va);
    for (const c of T.chunks) if (inV(c.x, 0.4, c.z, 7)) { gl.drawElements(gl.TRIANGLES, c.n, gl.UNSIGNED_INT, c.s); st.tris += c.n / 3; st.calls++; }
    // Unités masquées par un bâtiment : silhouette à la couleur du camp, dessinée une seule fois par pixel.
    gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    gl.stencilFunc(gl.EQUAL, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); gl.depthFunc(gl.GREATER); gl.depthMask(false);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    const blend = (p) => p.u.uBlend && gl.uniform1f(p.u.uBlend, 1);
    drawLists(lists, P.obj, P.ghost, blend, 'u');
    gl.disable(gl.BLEND); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.STENCIL_TEST);
    drawLists(lists, P.obj, P.skin, blend, 'u');
    if (cam.ground > 0.02) { gl.useProgram(P.sky.p); common(P.sky); gl.bindVertexArray(va0); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true); }
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    if (T.waterCount) { gl.useProgram(P.water.p); common(P.water); gl.bindVertexArray(T.wva); gl.drawArrays(gl.TRIANGLES, 0, T.waterCount); st.calls++; }
    gl.depthMask(false);
    quads(P.dec, dd, decals(al, ordPt));
    gl.depthMask(true);
    // Fantômes de construction
    const gh = pendingBuilds().map((o) => [o.kind, o.tx, o.ty, 0]), M = G.mode;
    if (M && M.t === 'place') gh.push([M.kind, M.tx, M.ty, M.ok ? 1 : 2]);
    for (const [k, tx, ty, s] of gh) {
      const d = DEF[k], x = (tx + d.w / 2) * 2, z = (ty + d.h / 2) * 2;
      colLists(); push(k, 1, false, x, k === 'bridge' ? 0 : groundH(x, z) + 0.03, z, 0, 1, ME, k === 'bridge' ? spanMask(tx, ty) : emblem(ME), 0, 0, 0, 0, 0, 0, 0, 1e4, 1);
      gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      drawLists(lists, P.obj, P.skin, (p) => { gl.uniform4f(p.u.uTint, ...(s === 2 ? [0.7, 0.06, 0.03, 0.5] : [0.25, 0.42, 0.75, 0.22])); gl.uniform1f(p.u.uAlpha, s ? 0.72 : 0.42); });
    }
    gl.depthMask(false);
    const pa = particles(G.paused ? 0 : dt); quads(P.par, pa, pa.length / FL);
    gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
    if (st.frame % 240 === 0) for (const [k, v] of A) if (st.frame - v.seen > 600) A.delete(k);
  }

  // ---- portraits et icônes tirés des modèles ----
  function portraits() {
    const N = 144, fb = gl.createFramebuffer(), rb = gl.createRenderbuffer(), db = gl.createRenderbuffer(), fb2 = gl.createFramebuffer(), t2 = gl.createTexture(), out = {};
    const sm = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, sm, gl.RGBA8, N, N);
    gl.bindRenderbuffer(gl.RENDERBUFFER, db); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, sm, gl.DEPTH_COMPONENT24, N, N);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, t2); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, N, N);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, db);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb2); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t2, 0);
    const keep = { ...cam }, kf = fogOn, ks = shOn; fogOn = 0; shOn = 0;
    const c2 = document.createElement('canvas'); c2.width = c2.height = N; const g2 = c2.getContext('2d'), px = new Uint8Array(N * N * 4);
    const VIEW = { worker: [1.5, 0.72], soldier: [1.52, 0.8], archer: [1.52, 0.78], knight: [1.75, 1.5], catapult: [0.9, 2.5], monk: [1.5, 0.95], militia: [1.5, 0.8], airship: [2.6, 7.6] };
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    for (const kind of Object.keys(DEF)) for (const team of kind === 'mine' ? [2] : [0, 1]) {
      const B = DEF[kind].B, h = B ? BH[kind] : 0, [cy, sz] = B ? [h * 0.46, Math.max(h * 1.04, DEF[kind].w * 2 * 1.28)] : VIEW[kind];
      const yaw = B ? -0.62 : 0.5, pit = B ? 0.5 : 0.1, D = sz / 2 / Math.tan(0.22), dir = [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit)];
      cam.eye = [dir[0] * D, cy + dir[1] * D, dir[2] * D]; cam.vp = M4.mul(M4.persp(0.44, 1, 0.2, D * 3 + 20), M4.look(cam.eye, dir, [0, 1, 0])); cam.ground = 0;
      lists.clear(); const mk = (kind === 'bridge' ? (1 << 11) | (1 << 13) | (1 << 14) : 0) | emblem(team) | (kind === 'catapult' ? 2 : 0) | (kind === 'worker' ? 1 << 5 : kind === 'militia' ? 1 << 5 : kind === 'soldier' ? (1 << 5) | (1 << 7) : kind === 'archer' ? 1 << 5 : kind === 'monk' ? 1 << 7 : 0) | gearOf(kind, 2, 2)[0], C = B ? null : meta.rigs[kind].clips.idle;
      push(kind, 0, !B, 0, 0, 0, 0, 1, team, mk, 0.3, B ? 0 : C.f, B ? 0 : C.f, 0, gearOf(kind, 2, 2)[1], 0, 0, 1e4, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, N, N); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, inst); drawLists(lists, P.obj, P.skin);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb2); gl.blitFramebuffer(0, 0, N, N, 0, 0, N, N, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb2); gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const im = g2.createImageData(N, N); for (let y = 0; y < N; y++) im.data.set(px.subarray((N - 1 - y) * N * 4, (N - y) * N * 4), y * N * 4);
      g2.putImageData(im, 0, 0); out[kind + team] = c2.toDataURL();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null);
    gl.deleteFramebuffer(fb); gl.deleteFramebuffer(fb2); gl.deleteRenderbuffer(rb); gl.deleteRenderbuffer(db); gl.deleteTexture(t2);
    Object.assign(cam, keep); fogOn = kf; shOn = ks;
    return out;
  }

  return {
    gl, st, Q, fx, portraits, render,
    setLod(k) { lodK = k; },
    heightOf: (k) => BH[k],
    setShadow(s) { Q.shadow = s; if (s) shadowSize(s); },
    worldReady() {
      // Le soleil est dans le dos de chaque joueur : aucun camp ne voit que des façades à l'ombre.
      const s = ME ? -1 : 1; SUN[0] = -Math.abs(SUN[0]) * s; SUN[2] = Math.abs(SUN[2]) * s;
      T.build(); for (const e of G.ents) if (e.isB && e.kind !== 'bridge') T.flatten(e); scatter(); A.clear(); parts.length = 0; gx = 1e9; for (let i = 0; i < NT; i++) { fogV[i * 2] = vis[i] ? 255 : 0; fogV[i * 2 + 1] = expl[i] ? 255 : 0; } },
    built(b) { if (b.kind === 'bridge') return; T.flatten(b); gx = 1e9; for (const p of props) p.y = groundH(p.x, p.z); for (const t of trees) if (t.i < NT) t.y = groundH(t.x, t.z) - 0.05; },
    treeCut(i) { T.treeCut(i); gx = 1e9; },
    resize(w, h) { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } },
  };
}
