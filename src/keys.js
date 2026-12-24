// Raccourcis configurables : table des actions, profils, conflits, enregistrement local.
const STORE = 'tdb-touches';
// ctx : panneaux où l'action est active, '*' = partout. mod : touche à maintenir. alt : seconde touche d'une même action.
const A = (id, label, group, ctx, def, x) => ({ id, label, group, ctx, def, ...x });
const ALL = ['*'], BLD = ['hall', 'barracks', 'workshop', 'forge', 'depot', 'church', 'academy', 'tower', 'chantier'];
// Disposition AZERTY : ZQSD déplace la vue, les touches juste à droite (E R T / F G H / C V B) pilotent les bâtiments.
export const ACTIONS = [
  A('cam.up', 'Avancer', 'Déplacement de la vue', ALL, 'Z'),
  A('cam.left', 'Gauche', 'Déplacement de la vue', ALL, 'Q'),
  A('cam.down', 'Reculer', 'Déplacement de la vue', ALL, 'S'),
  A('cam.right', 'Droite', 'Déplacement de la vue', ALL, 'D'),
  A('cam.up2', 'Avancer (2e touche)', 'Déplacement de la vue', ALL, 'ArrowUp', { alt: 'cam.up' }),
  A('cam.left2', 'Gauche (2e touche)', 'Déplacement de la vue', ALL, 'ArrowLeft', { alt: 'cam.left' }),
  A('cam.down2', 'Reculer (2e touche)', 'Déplacement de la vue', ALL, 'ArrowDown', { alt: 'cam.down' }),
  A('cam.right2', 'Droite (2e touche)', 'Déplacement de la vue', ALL, 'ArrowRight', { alt: 'cam.right' }),
  A('cam.rotl', 'Pivoter à gauche', 'Caméra', ALL, 'I'),
  A('cam.rotr', 'Pivoter à droite', 'Caméra', ALL, 'O'),
  A('cam.tup', 'Incliner vers l’horizon', 'Caméra', ALL, 'L'),
  A('cam.tdn', 'Incliner vers le sol', 'Caméra', ALL, 'K'),
  A('cam.in', 'Zoom avant', 'Caméra', ALL, 'PageUp'),
  A('cam.out', 'Zoom arrière', 'Caméra', ALL, 'PageDown'),
  A('cam.eye', 'Vue à hauteur de tête', 'Caméra', ALL, 'W'),
  A('cam.follow', 'Suivre l’unité choisie', 'Caméra', ALL, 'P'),
  A('cam.reset', 'Vue d’origine', 'Caméra', ALL, 'Home'),
  A('sel.army', 'Toute l’armée', 'Sélection', ALL, 'Tab'),
  A('sel.idle', 'Paysan inactif suivant', 'Sélection', ALL, '.'),
  A('sel.hall', 'Hôtel de ville suivant', 'Sélection', ALL, 'N'),
  A('sel.alert', 'Aller à la dernière alerte', 'Sélection', ALL, 'Space'),
  ...Array.from({ length: 9 }, (_, i) => A('grp.' + (i + 1), `Groupe ${i + 1}`, 'Groupes', ALL, 'Digit' + (i + 1))),
  A('mod.group', 'Maintenir : créer un groupe, même type', 'Groupes', ALL, 'Ctrl', { mod: 1 }),
  A('mod.queue', 'Maintenir : enchaîner, ajouter', 'Ordres', ALL, 'Shift', { mod: 1 }),
  A('sys.queue', 'Enchaîner (bascule)', 'Ordres', ALL, 'U'),
  A('sys.place', 'Valider le placement', 'Ordres', ALL, 'Enter'),
  A('sys.cancel', 'Annuler, désélectionner', 'Ordres', ALL, 'Escape'),
  A('sys.pause', 'Pause', 'Ordres', ALL, 'F10'),
  A('u.move', 'Déplacer', 'Unités', ['unit'], 'M'),
  A('u.stop', 'Stop', 'Unités', ['unit'], 'X'),
  A('u.attack', 'Attaquer', 'Unités', ['unit'], 'A'),
  A('u.hold', 'Tenir la position', 'Unités', ['unit'], 'H'),
  A('u.repair', 'Réparer', 'Unités', ['unit'], 'V'),
  A('u.ground', 'Tirer au sol (catapulte)', 'Unités', ['unit'], 'F'),
  A('u.heal', 'Soigner', 'Unités', ['unit'], 'G'),
  A('u.convert', 'Convertir', 'Unités', ['unit'], 'C'),
  A('u.gather', 'Récolter', 'Unités', ['unit'], 'R'),
  A('u.build', 'Bâtir', 'Unités', ['unit'], 'B'),
  A('u.return', 'Rapporter la charge', 'Unités', ['unit'], 'T'),
  A('c.hall', 'Hôtel de ville', 'Construire', ['build'], 'E'),
  A('c.farm', 'Ferme', 'Construire', ['build'], 'R'),
  A('c.barracks', 'Caserne', 'Construire', ['build'], 'T'),
  A('c.bridge', 'Pont', 'Construire', ['build'], 'Y'),
  A('c.depot', 'Dépôt', 'Construire', ['build'], 'F'),
  A('c.tower', 'Tour de garde', 'Construire', ['build'], 'G'),
  A('c.forge', 'Forge', 'Construire', ['build'], 'H'),
  A('c.workshop', 'Atelier', 'Construire', ['build'], 'C'),
  A('c.church', 'Église', 'Construire', ['build'], 'V'),
  A('c.academy', 'Académie', 'Construire', ['build'], 'B'),
  A('c.back', 'Retour', 'Construire', ['build'], 'J'),
  A('b.worker', 'Former un paysan', 'Bâtiments', ['hall'], 'E'),
  A('b.soldier', 'Former un lancier', 'Bâtiments', ['barracks'], 'E'),
  A('b.archer', 'Former un archer', 'Bâtiments', ['barracks'], 'R'),
  A('b.knight', 'Former un cavalier', 'Bâtiments', ['barracks'], 'T'),
  A('b.catapult', 'Construire une catapulte', 'Bâtiments', ['workshop'], 'E'),
  A('b.airship', 'Construire un dirigeable', 'Bâtiments', ['workshop'], 'R'),
  A('b.militia', 'Lever un milicien', 'Bâtiments', ['tower'], 'E'),
  A('b.upAtk', 'Armes', 'Bâtiments', ['forge'], 'E'),
  A('b.upArm', 'Boucliers et armures', 'Bâtiments', ['forge'], 'R'),
  A('b.upPick', 'Pioches', 'Bâtiments', ['depot'], 'E'),
  A('b.upAxe', 'Haches', 'Bâtiments', ['depot'], 'R'),
  A('b.monk', 'Former un moine', 'Bâtiments', ['church'], 'E'),
  A('b.upConv', 'Conversion', 'Bâtiments', ['church'], 'R'),
  A('b.upHp', 'Vigueur', 'Bâtiments', ['academy'], 'E'),
  A('b.upFire', 'Traits enflammés', 'Bâtiments', ['academy'], 'R'),
  A('b.upArch', 'Architecture', 'Bâtiments', ['academy'], 'T'),
  A('b.rally', 'Point de ralliement', 'Bâtiments', ['hall', 'barracks', 'workshop', 'church', 'tower'], 'F'),
  A('b.cancel', 'Annuler, retirer de la file', 'Bâtiments', BLD, 'G'),
];
const BY = new Map(ACTIONS.map((a) => [a.id, a]));
export const PRESETS = {
  azerty: { name: 'AZERTY', map: {} },
  qwerty: { name: 'QWERTY', map: { 'cam.up': 'W', 'cam.left': 'A', 'cam.eye': 'Z', 'u.attack': 'Q' } },
  fleches: { name: 'Flèches', map: { 'cam.up': '', 'cam.left': '', 'cam.down': '', 'cam.right': '', 'u.stop': 'S' } },
};
export const MODS = { Shift: 'Shift', Control: 'Ctrl', Meta: 'Ctrl', Alt: 'Alt' };
export const keys = { preset: 'azerty', map: {} };
export const keyOf = (id) => keys.map[id] || '';
/** Le modificateur affecté à une action (« mod.queue », « mod.group ») est-il enfoncé ? */
export function held(e, id) {
  const m = keyOf(id);
  return m === 'Shift' ? e.shiftKey : m === 'Ctrl' ? e.ctrlKey || e.metaKey : m === 'Alt' ? e.altKey : false;
}
/** Touche sans modificateur. Les chiffres sont lus par position : pas besoin de Maj sur un clavier AZERTY. */
export function baseKey(e) {
  if (/^(Digit|Numpad)/.test(e.code)) return e.code;
  if (e.key && e.key.length === 1 && e.key !== ' ') return e.key.toUpperCase();
  return e.code || e.key;
}
export function normKey(e) {
  const g = keyOf('mod.queue');
  return ((e.ctrlKey || e.metaKey) && g !== 'Ctrl' ? 'Ctrl+' : '') + (e.altKey && g !== 'Alt' ? 'Alt+' : '') + baseKey(e);
}
const NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Espace', PageUp: 'Pg préc.', PageDown: 'Pg suiv.', Home: 'Origine', End: 'Fin', Insert: 'Inser', Delete: 'Suppr', Enter: 'Entrée', Backspace: 'Retour', Escape: 'Échap', Shift: 'Maj' };
export const keyName = (k) => (!k ? '' : k.replace(/[^+]+$/, (x) => NAMES[x] || x.replace(/^Digit/, '').replace(/^Numpad/, 'Pavé ')));
/** Une action globale gêne tout le monde ; deux panneaux distincts peuvent partager une touche. */
export function conflicts(id, k) {
  const a = BY.get(id), any = (x) => x.ctx[0] === '*';
  return k ? ACTIONS.filter((b) => b.id !== id && keyOf(b.id) === k && (any(a) || any(b) || b.ctx.some((c) => a.ctx.includes(c)))) : [];
}
// Touches que le navigateur ou le système interceptent.
export const RESERVED = /^(Ctrl\+)?(Alt\+)?(F5|F11|F12|CapsLock|Dead|Unidentified|Process|ContextMenu|OSLeft|OSRight|MetaLeft|MetaRight)$|^Ctrl\+(W|T|N)$/;
/** Affecte une touche. Les actions en conflit sont libérées et renvoyées. */
export function bind(id, k) {
  const c = conflicts(id, k);
  for (const x of c) keys.map[x.id] = '';
  keys.map[id] = k;
  keys.preset = 'perso';
  save();
  return c;
}
const fill = (p) => { keys.map = Object.fromEntries(ACTIONS.map((a) => [a.id, PRESETS[p].map[a.id] ?? a.def])); keys.preset = p; };
export function applyPreset(p) { fill(p); save(); }
function save() { try { localStorage.setItem(STORE, JSON.stringify({ v: 2, ...keys })); } catch { /* stockage indisponible */ } }
export function loadKeys() {
  fill('azerty');
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (!s || s.v !== 2) return; // l'ancienne disposition (v1) n'est pas compatible avec ZQSD
    if (PRESETS[s.preset]) return fill(s.preset);
    keys.preset = 'perso';
    const saved = (a) => typeof s.map?.[a.id] === 'string';
    for (const a of ACTIONS) if (saved(a)) keys.map[a.id] = s.map[a.id];
    // « Retour » laisse V à l'église, sauf si le joueur l'avait déplacé lui-même.
    if (!saved(BY.get('c.church')) && keys.map['c.back'] === 'V') keys.map['c.back'] = 'Y';
    // Puis Y au pont : « Retour » passe sur J, que « Suivre l'unité » quitte pour P.
    if (!saved(BY.get('c.bridge')) && keys.map['c.back'] === 'Y') {
      if (keys.map['cam.follow'] === 'J' && !conflicts('cam.follow', 'P').length) keys.map['cam.follow'] = 'P';
      if (!conflicts('c.back', 'J').length) keys.map['c.back'] = 'J';
    }
    // Une action ajoutée depuis l'enregistrement ne prend pas une touche déjà choisie par le joueur.
    for (const a of ACTIONS) if (!saved(a) && conflicts(a.id, keys.map[a.id]).some(saved)) keys.map[a.id] = '';
  } catch { /* réglages illisibles : profil par défaut */ }
}
export function globalAction(k) { const a = k && ACTIONS.find((a) => a.ctx[0] === '*' && !a.mod && keyOf(a.id) === k); return a ? a.alt || a.id : undefined; }
fill('azerty');
