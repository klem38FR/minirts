// Raccourcis clavier configurables : table des actions, profils, conflits, enregistrement local.
const STORE = 'tdb-touches';
// ctx : panneaux où l'action est active. '*' = partout. Deux actions ne se gênent que si leurs contextes se croisent.
const A = (id, label, group, ctx, def) => ({ id, label, group, ctx, def });
const BLD = ['hall', 'barracks', 'workshop', 'forge', 'depot', 'chantier'];
export const ACTIONS = [
  A('cam.up', 'Avancer la vue', 'Caméra', ['*'], 'ArrowUp'),
  A('cam.down', 'Reculer la vue', 'Caméra', ['*'], 'ArrowDown'),
  A('cam.left', 'Vue vers la gauche', 'Caméra', ['*'], 'ArrowLeft'),
  A('cam.right', 'Vue vers la droite', 'Caméra', ['*'], 'ArrowRight'),
  A('cam.rotl', 'Pivoter à gauche', 'Caméra', ['*'], 'I'),
  A('cam.rotr', 'Pivoter à droite', 'Caméra', ['*'], 'O'),
  A('cam.in', 'Zoom avant', 'Caméra', ['*'], 'PageUp'),
  A('cam.out', 'Zoom arrière', 'Caméra', ['*'], 'PageDown'),
  A('cam.eye', 'Vue à hauteur de tête', 'Caméra', ['*'], 'V'),
  A('cam.follow', 'Suivre l’unité choisie', 'Caméra', ['*'], 'G'),
  A('cam.reset', 'Vue isométrique d’origine', 'Caméra', ['*'], 'Home'),
  A('sel.army', 'Toute l’armée', 'Sélection', ['*'], 'Q'),
  A('sel.idle', 'Paysan inactif suivant', 'Sélection', ['*'], '.'),
  A('sel.hall', 'Hôtel de ville suivant', 'Sélection', ['*'], 'N'),
  A('sel.alert', 'Aller à la dernière alerte', 'Sélection', ['*'], 'Space'),
  A('sys.queue', 'Enchaîner les ordres (bascule)', 'Sélection', ['*'], 'U'),
  A('sys.pause', 'Menu pause', 'Sélection', ['*'], 'F10'),
  A('u.move', 'Déplacer', 'Unités', ['unit'], 'M'),
  A('u.stop', 'Stop', 'Unités', ['unit'], 'S'),
  A('u.attack', 'Attaquer', 'Unités', ['unit'], 'A'),
  A('u.hold', 'Tenir la position', 'Unités', ['unit'], 'H'),
  A('u.gather', 'Récolter', 'Unités', ['unit'], 'R'),
  A('u.build', 'Bâtir', 'Unités', ['unit'], 'B'),
  A('u.return', 'Rapporter la charge', 'Unités', ['unit'], 'T'),
  A('b.worker', 'Former un paysan', 'Bâtiments', ['hall'], 'P'),
  A('b.soldier', 'Former un lancier', 'Bâtiments', ['barracks'], 'L'),
  A('b.archer', 'Former un archer', 'Bâtiments', ['barracks'], 'A'),
  A('b.knight', 'Former un cavalier', 'Bâtiments', ['barracks'], 'C'),
  A('b.catapult', 'Construire une catapulte', 'Bâtiments', ['workshop'], 'K'),
  A('b.upAtk', 'Lames trempées', 'Bâtiments', ['forge'], 'L'),
  A('b.upArm', 'Cottes de mailles', 'Bâtiments', ['forge'], 'M'),
  A('b.upPick', 'Pioches', 'Bâtiments', ['depot'], 'P'),
  A('b.upAxe', 'Haches', 'Bâtiments', ['depot'], 'H'),
  A('b.rally', 'Point de ralliement', 'Bâtiments', ['hall', 'barracks', 'workshop'], 'R'),
  A('b.cancel', 'Annuler / retirer de la file', 'Bâtiments', BLD, 'X'),
  ...['A', 'Z', 'E', 'Q', 'S', 'D', 'W', 'X', 'C'].map((k, i) => A('slot.' + (i + 1), `Case ${i + 1} (ligne ${((i / 3) | 0) + 1}, colonne ${(i % 3) + 1})`, 'Grille', ['build'], k)),
];
const BY = new Map(ACTIONS.map((a) => [a.id, a]));
const QW = { 'slot.1': 'Q', 'slot.2': 'W', 'slot.3': 'E', 'slot.4': 'A', 'slot.5': 'S', 'slot.6': 'D', 'slot.7': 'Z', 'slot.8': 'X', 'slot.9': 'C' };
export const PRESETS = {
  azerty: { name: 'AZERTY', grid: false, map: {} },
  qwerty: { name: 'QWERTY', grid: false, map: QW },
  grille: { name: 'Grille AZERTY', grid: true, map: { 'sel.army': 'F' } },
  grilleq: { name: 'Grille QWERTY', grid: true, map: { ...QW, 'sel.army': 'F' } },
};
export const keys = { preset: 'azerty', grid: false, map: {} };

export function normKey(e) {
  let k;
  if (/^(Digit|Numpad)/.test(e.code)) k = e.code;
  else if (e.key && e.key.length === 1 && e.key !== ' ') k = e.key.toUpperCase();
  else k = e.code || e.key;
  return (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + k;
}
const NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Espace', PageUp: 'Pg préc.', PageDown: 'Pg suiv.', Home: 'Origine', End: 'Fin', Insert: 'Inser', Delete: 'Suppr', Tab: 'Tab', Enter: 'Entrée', Backspace: 'Retour' };
export const keyName = (k) => (!k ? '' : k.replace(/[^+]+$/, (x) => NAMES[x] || x.replace(/^Digit/, '').replace(/^Numpad/, 'Pavé ')));
export const keyOf = (id) => keys.map[id] || '';
const usable = (a) => !keys.grid || !['Unités', 'Bâtiments'].includes(a.group);
export const visibleActions = () => ACTIONS.filter(usable);

/** Actions en conflit réel (même touche, même panneau). */
export function conflicts(id, k) {
  const a = BY.get(id);
  return visibleActions().filter((b) => b.id !== id && k && keyOf(b.id) === k && (b.ctx.some((c) => a.ctx.includes(c))));
}
/** Actions globales masquées par un panneau : autorisé, mais signalé. */
export function shadowed(id) {
  const a = BY.get(id), k = keyOf(id);
  if (!k || a.ctx[0] !== '*') return [];
  return visibleActions().filter((b) => b.ctx[0] !== '*' && (keyOf(b.id) === k));
}
export const RESERVED = /^(Escape|Enter|(Ctrl\+)?Digit[1-9]|(Ctrl\+)?Numpad\d|Shift|Control|Alt|Meta|OS|CapsLock|F5|F11|F12|Dead|Unidentified)/;
/** Affecte une touche. Les actions en conflit sont libérées et renvoyées. */
export function bind(id, k) {
  const c = conflicts(id, k);
  for (const x of c) keys.map[x.id] = '';
  keys.map[id] = k;
  keys.preset = 'perso';
  save();
  return c;
}
export function applyPreset(p) {
  const P = PRESETS[p];
  keys.preset = p;
  keys.grid = P.grid;
  keys.map = Object.fromEntries(ACTIONS.map((a) => [a.id, P.map[a.id] ?? a.def]));
  save();
}
function save() {
  try { localStorage.setItem(STORE, JSON.stringify({ v: 1, ...keys })); } catch { /* stockage indisponible */ }
}
export function loadKeys() {
  applyDefault();
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (!s || s.v !== 1) return;
    keys.preset = PRESETS[s.preset] ? s.preset : 'perso';
    keys.grid = !!s.grid;
    for (const a of ACTIONS) if (typeof s.map?.[a.id] === 'string') keys.map[a.id] = s.map[a.id];
  } catch { /* réglages illisibles : profil par défaut */ }
}
function applyDefault() {
  keys.preset = 'azerty'; keys.grid = false;
  keys.map = Object.fromEntries(ACTIONS.map((a) => [a.id, a.def]));
}
/** Action globale pour une touche donnée. */
export const globalAction = (k) => ACTIONS.find((a) => a.ctx[0] === '*' && keyOf(a.id) === k)?.id;
applyDefault();
