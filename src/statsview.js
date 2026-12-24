// Bilan de fin de partie : tableaux et courbes. Une couleur par camp, partout la même ; une seule échelle par graphique.
import { DEF, UPG } from './config.js';
import { G, ME } from './sim/state.js';
import { byType } from './sim/stats.js';
import { teamName } from './ui.js';

const COL = ['#4a8ae0', '#d9503f'], NS = 'http://www.w3.org/2000/svg';
const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
const sv = (t, a, p) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); p?.append(e); return e; };
const num = (v) => Math.round(+v || 0).toLocaleString('fr-FR');
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
const plain = (t) => { const d = el('i'); d.innerHTML = teamName(t); return d.textContent; };
let box, tab = 'res', table = false, extra = {}, T = [];

// ---- tableaux ----
const head = (tr, c) => { for (const t of T) { const th = el('th'); const k = el('i', 'key'); k.style.background = COL[t]; th.append(k, plain(t)); tr.append(th); } if (c) tr.append(el('th', 'share', c)); };
/** Comparaison ligne à ligne ; part : barre de répartition entre les deux camps. */
function versus(title, rows, part = true) {
  const s = el('section', 'sv'), t = el('table'), h = el('tr'), th = el('thead'), b = el('tbody');
  s.append(el('h3', '', title)); h.append(el('th')); head(h, part ? 'Répartition' : ''); th.append(h);
  for (const [label, f, fmt = num, tip] of rows) {
    const v = T.map(f), r = el('tr'), l = el('th', '', label);
    l.scope = 'row'; if (tip) l.title = tip;
    r.append(l); v.forEach((x) => r.append(el('td', '', x == null ? '–' : fmt(x))));
    if (part) {
      const c = el('td', 'share'), a = Math.max(0, +v[0] || 0), z = Math.max(0, +v[1] || 0);
      if (a + z > 0) { const bar = el('div', 'tug'); bar.title = `${plain(T[0])} ${Math.round((a / (a + z)) * 100)} %, ${plain(T[1])} ${Math.round((z / (a + z)) * 100)} %`; [a, z].forEach((x, i) => { if (x) { const q = el('i'); q.style.flexGrow = x; q.style.background = COL[T[i]]; bar.append(q); } }); c.append(bar); }
      r.append(c);
    }
    b.append(r);
  }
  t.append(th, b); const w = el('div', 'scroll'); w.append(t); s.append(w);
  return s;
}
/** Détail par type : trois colonnes par camp. */
function detail(title, kinds, cols) {
  const s = el('section', 'sv'), t = el('table', 'det'), h1 = el('tr'), h2 = el('tr'), th = el('thead'), b = el('tbody');
  s.append(el('h3', '', title)); h1.append(el('th')); h2.append(el('th'));
  for (const q of T) { const c = el('th'); c.colSpan = cols.length; const k = el('i', 'key'); k.style.background = COL[q]; c.append(k, plain(q)); h1.append(c); cols.forEach(([n]) => h2.append(el('th', '', n))); }
  th.append(h1, h2);
  for (const k of kinds) {
    const v = T.flatMap((q) => cols.map(([, f]) => +(f(G.stats[q])?.[k] || 0)));
    if (!v.some(Boolean)) continue;
    const r = el('tr'), l = el('th', '', DEF[k].name); l.scope = 'row'; r.append(l); v.forEach((x) => r.append(el('td', x ? '' : 'nil', num(x)))); b.append(r);
  }
  if (!b.children.length) return s.append(el('p', 'st', 'Rien à signaler.')), s;
  t.append(th, b); const w = el('div', 'scroll'); w.append(t); s.append(w);
  return s;
}

// ---- graphiques ----
const nice = (m) => { if (m <= 4) return 4; const p = 10 ** Math.floor(Math.log10(m / 4)), q = m / 4 / p; return (q <= 1 ? 1 : q <= 2 ? 2 : q <= 2.5 && p >= 10 ? 2.5 : q <= 5 ? 5 : 10) * p * 4; };
const axis = (v) => (v >= 10000 ? `${(v / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} k` : num(v));
function legend(mark = 'ln') { const l = el('div', 'lg'); for (const t of T) { const s = el('span'), k = el('i', mark); k.style.background = COL[t]; s.append(k, plain(t)); l.append(s); } return l; }
function shell(title, sub, mark) { const f = el('figure', 'ch'), c = el('figcaption'); c.append(el('b', '', title)); if (sub) c.append(el('span', '', sub)); f.append(c, legend(mark)); return f; }
function asTable(f, xs, ser, step) {
  f.querySelector('.lg').remove();
  const t = el('table'), h = el('tr'); h.append(el('th', '', 'Temps')); head(h); t.append(h);
  for (let i = 0; i < xs.length; i++) { if (i % step && i !== xs.length - 1) continue; const r = el('tr'); r.append(el('th', '', typeof xs[i] === 'number' ? mmss(xs[i]) : xs[i])); ser.forEach((s) => r.append(el('td', '', num(s[i])))); t.append(r); }
  const w = el('div', 'scroll'); w.append(t); f.append(w); return f;
}
const W = 460, Hh = 190, L = 42, R = 44, TP = 10, B = 24;
function frameAxes(svg, max, x0, x1, ticks) {
  const y = (v) => TP + (Hh - TP - B) * (1 - v / max);
  for (let i = 0; i <= 4; i++) { const v = (max / 4) * i; sv('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: i ? 'gr' : 'ax' }, svg); sv('text', { x: L - 6, y: y(v) + 4, class: 'tk', 'text-anchor': 'end' }, svg).textContent = axis(v); }
  for (const [x, t] of ticks) sv('text', { x, y: Hh - 6, class: 'tk', 'text-anchor': 'middle' }, svg).textContent = t;
  return y;
}
function tipOf(f) { const t = el('div', 'ctip'); t.hidden = true; f.append(t); return t; }
function showTip(t, xPct, title, vals) {
  t.replaceChildren(el('b', '', title)); vals.forEach((v, i) => { const r = el('div'), k = el('i', 'ln'); k.style.background = COL[T[i]]; r.append(k, el('strong', '', num(v)), el('span', '', plain(T[i]))); t.append(r); });
  t.hidden = false; t.style.left = xPct + '%'; t.classList.toggle('left', xPct > 55);
}
/** Courbes des deux camps, réticule au survol ou aux flèches du clavier. */
function lines(title, sub, key) {
  const f = shell(title, sub), H = G.hist, xs = H.t, get = typeof key === 'function' ? key : (s) => s[key], ser = T.map((t) => get(H.s[t]).map((v) => +v || 0));
  if (table) return asTable(f, xs, ser, Math.max(1, Math.ceil(xs.length / 12)));
  const end = Math.max(1, xs[xs.length - 1]), max = nice(Math.max(1, ...ser.flat())), X = (t) => L + ((W - L - R) * t) / end, wrap = el('div', 'plot'), svg = sv('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'img', tabindex: 0 });
  svg.setAttribute('aria-label', `${title}. ${T.map((t, i) => `${plain(t)} : ${num(ser[i].at(-1))} à la fin`).join(', ')}. Flèches gauche et droite pour parcourir.`);
  const st = [15, 30, 60, 120, 300, 600, 1200, 1800, 3600].find((s) => end / s <= 6) || 7200, ticks = []; for (let t = 0; t <= end; t += st) ticks.push([X(t), mmss(t)]);
  const y = frameAxes(svg, max, 0, end, ticks);
  ser.forEach((s, i) => sv('path', { d: s.map((v, j) => `${j ? 'L' : 'M'}${X(xs[j]).toFixed(1)} ${y(v).toFixed(1)}`).join(''), class: 'li', stroke: COL[T[i]] }, svg));
  // Valeurs finales au bout des courbes, seulement si elles ne se chevauchent pas.
  const ye = ser.map((s) => y(s.at(-1))), far = Math.abs(ye[0] - ye[1]) >= 13;
  ser.forEach((s, i) => { sv('circle', { cx: X(end), cy: ye[i], r: 4, fill: COL[T[i]], class: 'dot' }, svg); if (far || i === 0) sv('text', { x: X(end) + 8, y: ye[i] + 4, class: 'ev' }, svg).textContent = !far && ser[0].at(-1) !== ser[1].at(-1) ? '' : axis(s.at(-1)); });
  const cur = sv('line', { y1: TP, y2: Hh - B, class: 'cur', visibility: 'hidden' }, svg), ds = ser.map((_, i) => sv('circle', { r: 4, fill: COL[T[i]], class: 'dot', visibility: 'hidden' }, svg)), tip = tipOf(wrap); let at = xs.length - 1;
  const show = (j) => { at = Math.max(0, Math.min(xs.length - 1, j)); const x = X(xs[at]); cur.setAttribute('x1', x); cur.setAttribute('x2', x); cur.setAttribute('visibility', 'visible'); ds.forEach((d, i) => { d.setAttribute('cx', x); d.setAttribute('cy', y(ser[i][at])); d.setAttribute('visibility', 'visible'); }); showTip(tip, (x / W) * 100, mmss(xs[at]), ser.map((s) => s[at])); };
  const hide = () => { cur.setAttribute('visibility', 'hidden'); ds.forEach((d) => d.setAttribute('visibility', 'hidden')); tip.hidden = true; };
  svg.addEventListener('pointermove', (e) => { const r = svg.getBoundingClientRect(), t = (((e.clientX - r.left) / r.width) * W - L) / (W - L - R) * end; let j = 0; for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - t) < Math.abs(xs[j] - t)) j = i; show(j); });
  svg.addEventListener('pointerleave', hide); svg.addEventListener('focus', () => show(at)); svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); show(at + d); } });
  wrap.prepend(svg); f.append(wrap); return f;
}
/** Colonnes groupées par tranche de temps, à partir d'un compteur cumulé. */
function bursts(title, sub, key) {
  const H = G.hist, xs = H.t, end = Math.max(1, xs[xs.length - 1]), w = [15, 30, 60, 120, 300, 600].find((s) => end / s <= 14) || 1200, n = Math.max(1, Math.ceil(end / w)), f = shell(title, `${sub}, par tranche de ${w < 60 ? w + ' s' : w / 60 + ' min'}`, 'key');
  const ser = T.map((t) => { const o = new Array(n).fill(0); let p = 0; H.s[t][key].forEach((v, i) => { o[Math.min(n - 1, Math.floor(Math.max(0, xs[i] - 0.5) / w))] += v - p; p = v; }); return o; }), lab = Array.from({ length: n }, (_, i) => mmss(i * w));
  if (table) return asTable(f, lab, ser, 1);
  const max = nice(Math.max(1, ...ser.flat())), wrap = el('div', 'plot'), svg = sv('svg', { viewBox: `0 0 ${W} ${Hh}`, role: 'group' }), slot = (W - L - R) / n, bw = Math.min(18, (slot - 6) / 2), ev = Math.ceil(n / 6);
  svg.setAttribute('aria-label', title); const y = frameAxes(svg, max, 0, 0, lab.map((t, i) => [L + slot * (i + 0.5), i % ev ? '' : t])), tip = tipOf(wrap);
  for (let i = 0; i < n; i++) {
    const cx = L + slot * (i + 0.5), g = sv('g', { tabindex: 0, role: 'img', 'aria-label': `${lab[i]} : ${T.map((t, k) => `${plain(t)} ${ser[k][i]}`).join(', ')}`, class: 'col' }, svg);
    sv('rect', { x: L + slot * i, y: TP, width: slot, height: Hh - TP - B, fill: 'transparent' }, g);
    ser.forEach((s, k) => { if (!s[i]) return; const x = cx + (k ? 1 : -1 - bw), h = y(0) - y(s[i]), r = Math.min(4, h, bw / 2); sv('path', { d: `M${x} ${y(0)}V${y(0) - h + r}q0 ${-r} ${r} ${-r}H${x + bw - r}q${r} 0 ${r} ${r}V${y(0)}Z`, fill: COL[T[k]] }, g); });
    const on = () => showTip(tip, (cx / W) * 100, `${lab[i]} à ${mmss(Math.min(end, (i + 1) * w))}`, ser.map((s) => s[i])), off = () => (tip.hidden = true);
    g.addEventListener('pointerenter', on); g.addEventListener('pointerleave', off); g.addEventListener('focus', on); g.addEventListener('blur', off);
  }
  wrap.prepend(svg); f.append(wrap); return f;
}

// ---- onglets ----
const S = (t) => G.stats[t], sum = (a) => a[0] + a[1], units = Object.keys(DEF).filter((k) => !DEF[k].B), blds = Object.keys(DEF).filter((k) => DEF[k].B && k !== 'mine');
const grid = (...a) => { const g = el('div', 'gr2'); g.append(...a); return g; };
const TABS = {
  res: ['Résumé', () => {
    const best = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0];
    return [versus('Face à face', [
      ['Or et bois récoltés', (t) => S(t).gold + S(t).wood], ['Unités formées', (t) => S(t).made], ['Population maximale', (t) => S(t).popMax],
      ['Unités ennemies tuées', (t) => S(t).kills], ['Unités perdues', (t) => S(t).lost], ['Bâtiments construits', (t) => S(t).built], ['Bâtiments ennemis détruits', (t) => S(t).razed], ['Unités converties', (t) => S(t).conv], ['Dégâts infligés', (t) => S(t).dmg]]),
    versus('Style de jeu', [
      ['Tués pour une perte', (t) => (S(t).lost ? S(t).kills / S(t).lost : S(t).kills || null), (v) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })], ['Unité la plus formée', (t) => best(S(t).mk)?.[0], (k) => DEF[k].name], ['Unité la plus perdue', (t) => best(Object.fromEntries(Object.entries(S(t).ls).filter((q) => q[1] > 0)))?.[0], (k) => DEF[k].name],
      ['Actions par minute (moyenne)', (t) => extra.apm?.[t]?.[0]], ['Actions par minute (pointe)', (t) => extra.apm?.[t]?.[1]]], false),
    grid(lines('Armée', 'Unités militaires vivantes', 'mil'), lines('Richesse produite', 'Or et bois récoltés, cumul', (s) => s.gold.map((v, i) => v + s.wood[i])))];
  }],
  eco: ['Économie', () => {
    const m = Math.max(1 / 6, G.time / 60);
    return [grid(lines('Or récolté', 'Cumul', 'gold'), lines('Bois récolté', 'Cumul', 'wood'), lines('Or en réserve', 'Non dépensé, à chaque instant', 'stockG'), lines('Bois en réserve', 'Non dépensé, à chaque instant', 'stockW')),
      versus('Récolte et dépenses', [['Or récolté', (t) => S(t).gold], ['Bois récolté', (t) => S(t).wood], ['Or par minute', (t) => S(t).gold / m], ['Bois par minute', (t) => S(t).wood / m], ['Dépensé en unités', (t) => sum(S(t).sp.u), num, 'Or et bois'], ['Dépensé en bâtiments', (t) => sum(S(t).sp.b), num, 'Or et bois, remboursements déduits'], ['Dépensé en recherches', (t) => sum(S(t).sp.r), num, 'Or et bois'], ['Dépensé en réparations', (t) => sum(S(t).sp.m), num, 'Or et bois'], ['Temps perdu par les paysans inactifs', (t) => S(t).idle, mmss, 'Somme des temps d’inactivité de tous les paysans']])];
  }],
  pop: ['Population', () => [grid(lines('Civils', 'Paysans, moines et dirigeables vivants', 'civ'), lines('Militaires', 'Combattants vivants', 'mil')),
    versus('Civils et militaires', [['Civils formés', (t) => byType(S(t).mk, true)], ['Militaires formés', (t) => byType(S(t).mk, false)], ['Civils perdus', (t) => byType(S(t).ls, true)], ['Militaires perdus', (t) => byType(S(t).ls, false)], ['Population maximale', (t) => S(t).popMax], ['Armée maximale', (t) => S(t).milMax], ['Miliciens rentrés chez eux', (t) => S(t).gone]]),
    detail('Par type d’unité', units, [['Formés', (s) => s.mk], ['Perdus', (s) => s.ls], ['Tués', (s) => s.kl]])]],
  war: ['Combats', () => [grid(bursts('Unités ennemies tuées', 'Rythme des combats', 'kills'), lines('Unités perdues', 'Cumul', 'lost')),
    versus('Bilan des combats', [['Civils ennemis tués', (t) => byType(S(t).kl, true)], ['Militaires ennemis tués', (t) => byType(S(t).kl, false)], ['Dégâts infligés', (t) => S(t).dmg], ['dont aux bâtiments', (t) => S(t).dmgB], ['Dégâts reçus', (t) => S(t).hit], ['Tués par leur propre camp', (t) => S(t).own, num, 'Tirs de catapulte sur la mêlée, ponts sabordés'], ['Points de vie soignés', (t) => S(t).heal], ['Unités ennemies converties', (t) => S(t).conv]])]],
  bat: ['Bâtiments', () => [grid(lines('Bâtiments debout', 'Hors ponts', 'blds'), bursts('Unités perdues', 'Pour situer les assauts', 'lost')),
    versus('Construction et destruction', [['Construits', (t) => S(t).built], ['Perdus', (t) => S(t).bLost], ['Détruits chez l’ennemi', (t) => S(t).razed], ['Points de vie réparés', (t) => S(t).mend], ['Travées de pont posées', (t) => S(t).bt.bridge]]),
    detail('Par type de bâtiment', blds, [['Bâtis', (s) => s.bt], ['Perdus', (s) => s.bl], ['Détruits', (s) => s.rz]])]],
  evt: ['Chronologie', () => {
    const s = el('section', 'sv'), t = el('table', 'evt'); s.append(el('h3', '', 'Faits marquants'));
    const TXT = { b: (k) => `Premier bâtiment : ${DEF[k].name}`, u: (k) => `Première unité : ${DEF[k].name}`, r: (k, n) => `Recherche : ${UPG[k].name}${UPG[k].max > 1 ? `, niveau ${n}` : ''}`, f: () => 'Premier sang : ouvre les hostilités', d: (k) => `Détruit : ${DEF[k].name}`, c: (k) => `Convertit : ${DEF[k].name}` };
    for (const [at, team, w, k, n] of G.hist.ev) { if (!TXT[w] || !(DEF[k] || UPG[k])) continue; const r = el('tr'), c = el('td'), q = el('i', 'key'); q.style.background = COL[team]; c.append(q, plain(team)); r.append(el('th', '', mmss(at)), c, el('td', 'tx', TXT[w](k, n))); t.append(r); }
    if (!t.children.length) s.append(el('p', 'st', 'Aucun fait marquant.')); else { const w = el('div', 'scroll'); w.append(t); s.append(w); }
    return [s];
  }],
};
function draw() {
  const body = box.querySelector('.sbody');
  for (const b of box.querySelectorAll('[role=tab]')) { const on = b.dataset.t === tab; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; b.classList.toggle('on', on); }
  body.setAttribute('aria-labelledby', 'st-' + tab); body.replaceChildren(...TABS[tab][1]());
}
/** Construit le bilan dans l'élément donné. x : { apm: [[moyenne, pointe] par camp] } */
export function showStats(root, x) {
  box = root; extra = x; T = [ME, 1 - ME]; tab = 'res'; root.replaceChildren();
  if (!G.hist?.t?.length || !G.stats?.[0]?.sp) return root.append(el('p', 'st', 'Le bilan détaillé n’est pas disponible : la connexion avec l’hôte a été perdue avant la fin.'));
  const bar = el('div', 'sbar'), tl = el('div', 'stabs'), lab = el('label', 'stog'), cb = el('input'); tl.setAttribute('role', 'tablist'); tl.setAttribute('aria-label', 'Bilan');
  for (const [k, [n]] of Object.entries(TABS)) { const b = el('button', '', n); b.dataset.t = k; b.id = 'st-' + k; b.setAttribute('role', 'tab'); b.addEventListener('click', () => { tab = k; draw(); }); tl.append(b); }
  tl.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key], l = Object.keys(TABS); if (!d) return; e.preventDefault(); tab = l[(l.indexOf(tab) + d + l.length) % l.length]; draw(); box.querySelector('#st-' + tab).focus(); });
  cb.type = 'checkbox'; cb.checked = table; cb.addEventListener('change', () => { table = cb.checked; draw(); }); lab.append(cb, 'Courbes en tableaux');
  bar.append(tl, lab); const body = el('div', 'sbody'); body.setAttribute('role', 'tabpanel'); root.append(bar, body); draw();
}
