// Relief : hauteurs, matières au sol, terrassement sous les bâtiments, plan d'eau.
import { MW, MH, WATER, TREE, DEF } from '../config.js';
import { terrain, deck, tIdx } from '../sim/state.js';
import { gnoise } from '../sim/map.js';

const N = MW * 4 + 1; // un sommet tous les 0,5 m
const B = 24, NB = N + B * 2; // marge hors carte
export const H = new Float32Array(N * N);
const base = new Float32Array(N * N);
const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const tt = (x, y) => terrain[tIdx(clampi(x, 0, MW - 1), clampi(y, 0, MH - 1))];

export function groundH(x, z) {
  const u = clampi(x * 2, 0, N - 1.001), v = clampi(z * 2, 0, N - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i;
  return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + N] * (1 - a) + H[k + N + 1] * a) * b;
}
/** Altitude de croisière des dirigeables, juste au-dessus des plus grands arbres (m). */
export const ALT = 9.2;
const DECK = 0.53; // tablier des ponts, voir BRIDGE_Z dans blender/world.py
/** Hauteur où l'on pose le pied : relief, tablier de pont ou rampe d'accès. */
export function walkH(x, z) {
  const g = groundH(x, z), X = clampi((x / 2) | 0, 1, MW - 2), Y = clampi((z / 2) | 0, 1, MH - 2);
  if (deck[tIdx(X, Y)]) return DECK;
  let h = g;
  for (const [a, b, d] of [[1, 0, X * 2 + 2 - x], [-1, 0, x - X * 2], [0, 1, Y * 2 + 2 - z], [0, -1, z - Y * 2]]) if (d < 1.35 && deck[tIdx(X + a, Y + b)]) h = Math.max(h, DECK - d * 0.34);
  return h;
}
/** Hauteur des pieds d'une unité, ou de la quille d'un dirigeable. */
export const standH = (e, x, z) => (DEF[e.kind].air ? ALT : e.isB ? (e.kind === 'bridge' ? 0 : groundH(x, z)) : walkH(x, z));
/** Part d'un type de case autour d'un point (m), adoucie. */
function around(x, z, type, r) {
  let s = 0, w = 0;
  const cx = x / 2 - 0.5, cy = z / 2 - 0.5;
  for (let y = Math.floor(cy - r); y <= cy + r + 1; y++)
    for (let X = Math.floor(cx - r); X <= cx + r + 1; X++) {
      const d = Math.hypot(X - cx, y - cy), k = Math.max(0, 1 - d / (r + 0.5));
      w += k;
      if (tt(X, y) === type) s += k;
    }
  return w ? s / w : 0;
}

export function createTerrain(gl) {
  const vb = gl.createBuffer(), ib = gl.createBuffer(), va = gl.createVertexArray(), wb = gl.createBuffer(), wva = gl.createVertexArray();
  const data = new ArrayBuffer(NB * NB * 20), f = new Float32Array(data), b8 = new Int8Array(data), u8 = new Uint8Array(data);
  const idx = new Uint32Array((NB - 1) * (NB - 1) * 6);
  let q = 0, wn = 0;
  // Découpage en blocs pour l'élimination hors champ.
  const CH = 16, chunks = [];
  for (let cy = 0; cy < NB - 1; cy += CH)
    for (let cx = 0; cx < NB - 1; cx += CH) {
      const s = q;
      for (let j = cy; j < Math.min(cy + CH, NB - 1); j++)
        for (let i = cx; i < Math.min(cx + CH, NB - 1); i++) {
          const a = j * NB + i;
          idx[q++] = a; idx[q++] = a + NB; idx[q++] = a + 1; idx[q++] = a + 1; idx[q++] = a + NB; idx[q++] = a + NB + 1;
        }
      chunks.push({ s: s * 4, n: q - s, x: (cx + CH / 2 - B) / 2, z: (cy + CH / 2 - B) / 2 });
    }
  gl.bindVertexArray(va);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 20, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16);
  gl.bindVertexArray(wva);
  gl.bindBuffer(gl.ARRAY_BUFFER, wb);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
  gl.bindVertexArray(null);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, N, N);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
    gl.texParameteri(gl.TEXTURE_2D, k, v);

  const dirt = new Float32Array(N * N);
  function vert(i, j) {
    const o = j * NB + i, x = (i - B) / 2, z = (j - B) / 2, ci = clampi(i - B, 0, N - 1), cj = clampi(j - B, 0, N - 1), k = cj * N + ci;
    const out = Math.max(0, -x, x - MW * 2, -z, z - MH * 2);
    f[o * 5] = x; f[o * 5 + 1] = H[k] + out * 0.09 * (1 + 0.4 * Math.sin(x * 0.4 + z * 0.3)); f[o * 5 + 2] = z;
    const g = (a, b) => H[clampi(cj + b, 0, N - 1) * N + clampi(ci + a, 0, N - 1)];
    const nx = g(-1, 0) - g(1, 0), nz = g(0, -1) - g(0, 1), l = Math.hypot(nx, 1, nz);
    b8[o * 20 + 12] = (nx / l) * 127; b8[o * 20 + 13] = 127 / l; b8[o * 20 + 14] = (nz / l) * 127;
    const fo = around(x, z, TREE, 1.6), sh = around(x, z, WATER, 1.1);
    u8[o * 20 + 16] = clampi(fo * 1.5, 0, 1) * 255; u8[o * 20 + 17] = clampi(dirt[k], 0, 1) * 255;
    u8[o * 20 + 18] = clampi(sh * 2.4, 0, 1) * 255; u8[o * 20 + 19] = 255 * (1 - 0.35 * clampi(fo * 1.3, 0, 1));
  }
  function upload(x0, y0, x1, y1) {
    x0 = clampi(x0, 0, NB - 1); x1 = clampi(x1, 0, NB - 1); y0 = clampi(y0, 0, NB - 1); y1 = clampi(y1, 0, NB - 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    for (let j = y0; j <= y1; j++) {
      for (let i = x0; i <= x1; i++) vert(i, j);
      gl.bufferSubData(gl.ARRAY_BUFFER, (j * NB + x0) * 20, new Uint8Array(data, (j * NB + x0) * 20, (x1 - x0 + 1) * 20));
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RED, gl.FLOAT, H);
  }
  return {
    va, tex, chunks, wva,
    dirtAt: (x, z) => dirt[clampi(Math.round(z * 2), 0, N - 1) * N + clampi(Math.round(x * 2), 0, N - 1)],
    get waterCount() { return wn; },
    build() {
      dirt.fill(0);
      const wq = [];
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const x = i / 2, z = j / 2, w = around(x, z, WATER, 0.9);
          const n = gnoise(Math.min(MW - 0.01, x / 2), Math.min(MH - 0.01, z / 2));
          // rive : passage continu de la prairie (au-dessus de l'eau) au fond
          const land = n * 0.6 + 0.045 * Math.sin(x * 1.3 + Math.sin(z * 0.9)) * Math.cos(z * 1.1), t = Math.min(1, w * 1.8), k = t * t * (3 - 2 * t);
          base[j * N + i] = H[j * N + i] = land + (-0.8 - 0.35 * n - land) * k;
          // chemins : bruit étiré, plus marqué loin des arbres
          const p = Math.abs(gnoise(((x * 0.9 + 17) % (MW * 2)) / 2, ((z * 0.9 + 31) % (MH * 2)) / 2) - 0.5);
          dirt[j * N + i] = p < 0.035 ? 0.62 : 0;
        }
      for (let y = 0; y < MH; y++)
        for (let x = 0; x < MW; x++) {
          let near = false;
          for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (tt(x + a, y + b) === WATER) near = true;
          if (near) wq.push(x * 2, y * 2, x * 2 + 2, y * 2, x * 2, y * 2 + 2, x * 2 + 2, y * 2, x * 2 + 2, y * 2 + 2, x * 2, y * 2 + 2);
        }
      wn = wq.length / 2;
      gl.bindBuffer(gl.ARRAY_BUFFER, wb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(wq), gl.STATIC_DRAW);
      upload(0, 0, NB - 1, NB - 1);
    },
    /** Aplanit et tasse le sol sous un bâtiment. */
    flatten(b) {
      const x0 = b.tx * 4, y0 = b.ty * 4, x1 = x0 + b.w * 4, y1 = y0 + b.h * 4;
      let s = 0, n = 0;
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) (s += base[j * N + i]), n++;
      const h = Math.max(-0.05, s / n), m = 5;
      for (let j = Math.max(0, y0 - m); j <= Math.min(N - 1, y1 + m); j++)
        for (let i = Math.max(0, x0 - m); i <= Math.min(N - 1, x1 + m); i++) {
          const d = Math.hypot(Math.max(x0 - i, 0, i - x1), Math.max(y0 - j, 0, j - y1)), k = clampi(1 - d / m, 0, 1), e = k * k * (3 - 2 * k), o = j * N + i;
          H[o] += (h - H[o]) * e;
          dirt[o] = Math.max(dirt[o], e * 0.9);
        }
      upload(x0 - m - 1 + B, y0 - m - 1 + B, x1 + m + 1 + B, y1 + m + 1 + B);
    },
    treeCut(t) {
      const x = (t % MW) * 4 + B, y = ((t / MW) | 0) * 4 + B;
      upload(x - 10, y - 10, x + 14, y + 14);
    },
  };
}
