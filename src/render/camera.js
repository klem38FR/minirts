// Caméra continue : isométrique de loin, à hauteur de tête au zoom maximal.
// Unités monde : 1 case = 2 m, soit 16 px de simulation par mètre.
import { MW, MH } from '../config.js';
import { M4, norm, cross } from './gl.js';
import { groundH, walkH } from './terrain.js';

const ISO = Math.atan(1 / Math.SQRT2); // 35,26° : inclinaison isométrique exacte
const S0 = 62, S1 = 2.7; // hauteur de terrain visible, en mètres
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const cam = {
  x: 0, z: 0, zoom: 0.35, yaw: -Math.PI / 4, look: 0, // cibles
  cx: 0, cz: 0, cZoom: 0.35, cYaw: -Math.PI / 4, cLook: 0, // valeurs lissées
  W: 1, H: 1, eye: [0, 0, 0], vp: null, ivp: null, ground: 0, ppm: 1, dist: 1, follow: null, blocked: null,
  dir: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0],
};
export const ZOOM_EYE = 1;
export const viewHeight = (z) => S0 * Math.pow(S1 / S0, z);

export function clampCam() {
  cam.x = Math.max(1, Math.min(MW * 2 - 1, cam.x));
  cam.z = Math.max(1, Math.min(MH * 2 - 1, cam.z));
  cam.zoom = Math.max(0, Math.min(1, cam.zoom));
  const [lo, hi] = tilt(sm(0.52, 1, cam.zoom));
  cam.look = Math.max(lo, Math.min(hi, cam.look));
}
export function snapCam() {
  clampCam();
  Object.assign(cam, { cx: cam.x, cz: cam.z, cZoom: cam.zoom, cYaw: cam.yaw, cLook: cam.look });
}
// Inclinaison permise : de loin, entre rasante et presque verticale ; au sol, autour de l'horizon.
const basePitch = (g) => lerp(ISO, 0.035, g);
const tilt = (g) => [lerp(0.4, -0.45, g) - basePitch(g), lerp(1.45, 0.64, g) - basePitch(g)];
const params = (z, look) => {
  const g = sm(0.52, 1, z);
  return { g, S: viewHeight(z), fov: lerp(0.16, 0.98, sm(0.3, 1, z)), pitch: Math.max(tilt(g)[0], Math.min(tilt(g)[1], look)) + basePitch(g), fy: lerp(0.3, 1.52, g) };
};

export function updateCam(dt, W, H) {
  cam.W = W;
  cam.H = H;
  if (cam.follow) {
    if (cam.follow.dead) cam.follow = null;
    else {
      cam.x = cam.follow.x / 16;
      cam.z = cam.follow.y / 16;
    }
  }
  clampCam();
  const k = 1 - Math.exp(-dt * 13);
  cam.cx += (cam.x - cam.cx) * k;
  cam.cz += (cam.z - cam.cz) * k;
  cam.cZoom += (cam.zoom - cam.cZoom) * k;
  cam.cYaw += (cam.yaw - cam.cYaw) * k;
  cam.cLook += (cam.look - cam.cLook) * k;
  const { g, S, fov, pitch, fy } = params(cam.cZoom, cam.cLook);
  // Un écran étroit recule un peu pour garder une largeur utile.
  const asp = W / H, s = S * (asp < 1 ? lerp(1 / Math.sqrt(asp), 1, g) : 1);
  let d = s / 2 / Math.tan(fov / 2);
  const f = [Math.cos(cam.cYaw) * Math.cos(pitch), -Math.sin(pitch), Math.sin(cam.cYaw) * Math.cos(pitch)];
  const T = [cam.cx, walkH(cam.cx, cam.cz) + fy, cam.cz];
  // Au sol, la caméra reste devant les murs.
  if (g > 0.35 && cam.blocked) {
    let q = 0.3;
    while (q < d && !cam.blocked(T[0] - f[0] * (q + 0.35), T[1] - f[1] * q, T[2] - f[2] * (q + 0.35))) q += 0.15;
    d = Math.min(d, Math.max(0.6, q));
  }
  const e = [T[0] - f[0] * d, T[1] - f[1] * d, T[2] - f[2] * d];
  e[1] = Math.max(e[1], groundH(e[0], e[2]) + 0.45);
  const z = norm([e[0] - T[0], e[1] - T[1], e[2] - T[2]]);
  const near = g > 0.5 ? 0.08 : Math.max(0.3, d - s * 2.6 - 24), far = g > 0.02 ? 420 : d + s * 3.4 + 60;
  const P = M4.persp(fov, asp, near, far), Vw = M4.look(e, z, [0, 1, 0]);
  cam.eye = e;
  cam.dir = [-z[0], -z[1], -z[2]];
  cam.right = norm(cross([0, 1, 0], z));
  cam.up = cross(z, cam.right);
  cam.vp = M4.mul(P, Vw);
  cam.ivp = M4.inv(cam.vp);
  cam.ground = g;
  cam.dist = d;
  cam.view = s;
  cam.focal = H / 2 / Math.tan(fov / 2);
  cam.ppm = cam.focal / d;
}

/** Position écran (px CSS) et profondeur d'un point monde ; null derrière la caméra. */
export function project(x, y, z) {
  const m = cam.vp, w = m[3] * x + m[7] * y + m[11] * z + m[15];
  if (w <= 0.05) return null;
  return [
    ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * cam.W,
    (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * cam.H,
    w,
  ];
}
export function ray(sx, sy) {
  const nx = (sx / cam.W) * 2 - 1, ny = 1 - (sy / cam.H) * 2, m = cam.ivp;
  const at = (z) => {
    const w = m[3] * nx + m[7] * ny + m[11] * z + m[15];
    return [(m[0] * nx + m[4] * ny + m[8] * z + m[12]) / w, (m[1] * nx + m[5] * ny + m[9] * z + m[13]) / w, (m[2] * nx + m[6] * ny + m[10] * z + m[14]) / w];
  };
  const a = at(-1), b = at(0.9);
  return { o: a, d: norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]) };
}
/** Intersection du rayon avec le relief. Au-dessus de l'horizon, vise un point lointain. */
export function groundAt(sx, sy) {
  const { o, d } = ray(sx, sy);
  let t = 60;
  if (d[1] < -0.01) {
    t = -o[1] / d[1];
    for (let i = 0; i < 4; i++) t = (groundH(o[0] + d[0] * t, o[2] + d[2] * t) - o[1]) / d[1];
  }
  t = Math.max(0, Math.min(t, 700));
  return { x: o[0] + d[0] * t, z: o[2] + d[2] * t, t, o, d };
}
/** Zoom centré sur le point visé : ce point reste sous le curseur. */
export function zoomAt(sx, sy, dz) {
  const z0 = cam.zoom, z1 = Math.max(0, Math.min(1, z0 + dz));
  if (z1 === z0) return;
  if (!cam.follow) {
    const p = groundAt(sx, sy), k = 1 - viewHeight(z1) / viewHeight(z0);
    const lim = viewHeight(z0) * 1.2;
    let dx = p.x - cam.cx, dy = p.z - cam.cz;
    const l = Math.hypot(dx, dy);
    if (l > lim) (dx *= lim / l), (dy *= lim / l);
    cam.x += dx * k;
    cam.z += dy * k;
  }
  cam.zoom = z1;
  clampCam();
}
/** Déplacement relatif à l'écran : dx vers la droite, dy vers le haut, en mètres. */
export function panCam(dx, dy) {
  const c = Math.cos(cam.cYaw), s = Math.sin(cam.cYaw);
  cam.follow = null;
  cam.x += -s * dx + c * dy;
  cam.z += c * dx + s * dy;
  clampCam();
}
/** Coins de la vue au sol, pour la mini-carte. */
export function viewQuad() {
  const h = cam.ground > 0.3 ? 0.62 : 0;
  return [[0, cam.H * h], [cam.W, cam.H * h], [cam.W, cam.H], [0, cam.H]].map(([x, y]) => {
    const p = groundAt(x, y), dx = p.x - cam.eye[0], dz = p.z - cam.eye[2], l = Math.hypot(dx, dz), m = cam.ground > 0.3 ? Math.min(l, 40) / l : 1;
    return [cam.eye[0] + dx * m, cam.eye[2] + dz * m];
  });
}
