// Interface : panneau, commandes, messages, menus et réglage des raccourcis.
import { TEAM, DEF, UPG, BUILDABLE } from './config.js';
import { G, bus } from './sim/state.js';
import { lvl, upCost, armOf, carryAmt, atkOf, supply, hasBuilt, reqMet, afford, setOrder, clearQ, issue } from './sim/core.js';
import {
  ownUnits,
  ownBlds,
  startTarget,
  cancelMode,
  startPlace,
  confirmPlace,
  queueAt,
  unqueue,
  cancelBuilding,
  researching,
} from './sim/commands.js';
import {
  keys,
  keyOf,
  keyName,
  ACTIONS,
  visibleActions,
  PRESETS,
  applyPreset,
  bind,
  normKey,
  RESERVED,
  shadowed,
} from './keys.js';
export const $ = (s) => document.querySelector(s);
export const coarse = matchMedia('(pointer:coarse)').matches;
let ICONS = {};
export const setIcons = (i) => {
  ICONS = i;
};
const icon = (k, t = 0) => ICONS[k + (k === 'mine' ? 2 : t)] || ICONS[k + 0] || '';
export const hooks = { place: () => [0, 0], center() {}, hideKeys() {} };
const SVG = {
  move: '<path d="M4 12h14M13 6l6 6-6 6"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  attack: '<path d="M4 20 15 9M13 5h6v6M7 14l3 3"/>',
  hold: '<path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6z"/>',
  gather: '<path d="M5 20 14 11M8 5c5-1 9 1 11 5-4-1-8 0-11 2"/>',
  build: '<path d="M14 5l5 5-9 9-5-5zM4 20l3-3"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  rally: '<path d="M6 21V4M6 4h11l-3 4 3 4H6"/>',
  cancel: '<path d="M6 6l12 12M18 6 6 18"/>',
  ok: '<path d="M5 12l5 5 9-10"/>',
  ret: '<path d="M20 12H8M12 7l-5 5 5 5M4 4v16"/>',
  upAtk: '<path d="M5 19 16 8M14 4h6v6M3 13l8 8"/>',
  upArm: '<path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6zM9 10h6M9 14h6"/>',
  upPick: '<path d="M6 20 14 12M7 6c5-2 10 0 13 5-5-2-9-1-12 1zM17 17h4M19 15v4"/>',
  upAxe: '<path d="M6 20 15 11M12 6l6 6c2-3 1-6-2-8zM17 17h4M19 15v4"/>',
};
const svg = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${SVG[n]}</svg>`;
export function msg(t, cls) {
  const box = $('#msgs');
  if (box.lastChild && box.lastChild.textContent === t && box.lastChild.style.opacity !== '0') return;
  const d = document.createElement('div');
  d.className = 'msg ' + (cls || '');
  d.textContent = t;
  box.appendChild(d);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => {
    d.style.opacity = '0';
    setTimeout(() => d.remove(), 600);
  }, 3600);
}
function hpCls(f) {
  return f > 0.6 ? '' : f > 0.3 ? 'mid' : 'low';
}
function fmtT(s) {
  s = Math.floor(s);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function costTxt(c) {
  let s = `${c[0]}`;
  if (c[1]) s += `·${c[1]}`;
  return s;
}
function infoHTML() {
  const s = G.sel;
  if (!s.length)
    return `<div class="empty"><p class="t">${TEAM[0].name}</p><p>${G.lastTouch || coarse ? 'Touchez une unité ou un bâtiment. Appui long puis glisser pour un cadre.' : 'Cliquez sur une unité ou tracez un cadre de sélection.'}</p><p>Paysans inactifs : bouton en haut à droite.</p></div>`;
  const X = '<button class="desel" data-desel="1" aria-label="Désélectionner">✕</button>';
  if (s.length === 1) {
    const e = s[0],
      d = DEF[e.kind],
      f = e.hp / e.maxhp;
    let h = `<div class="one">${X}<div class="head"><img class="por" src="${icon(e.kind, e.team)}" alt=""><div style="min-width:0"><p class="nm">${d.name}</p><p class="sub">${e.kind === 'mine' ? 'Ressource' : TEAM[e.team].name}</p></div></div>`;
    if (e.kind === 'mine') return h + `<p class="st">Or restant : <b>${Math.max(0, e.gold)}</b></p></div>`;
    h += `<div class="hp"><i class="${hpCls(f)}" style="width:${Math.max(0, f * 100).toFixed(1)}%"></i><span>${Math.max(0, Math.ceil(e.hp))} / ${e.maxhp}</span></div>`;
    if (!e.isB) {
      const am = armOf(e);
      h += `<p class="st">Attaque <b>${atkOf(e)}</b> · Armure <b>${am}</b> (−${Math.round(100 - 1e4 / (100 + am))} %) · Portée <b>${d.rng < 1 ? 1 : d.rng}</b></p>`;
      if (d.bonus) h += `<p class="st">+1 d’attaque contre : <b>${DEF[d.bonus].name}</b></p>`;
      if (e.team === 0) h += `<p class="st">${statusOf(e)}</p>`;
    } else if (e.team === 0) {
      if (!e.done) h += `<p class="st">Construction : <b>${Math.floor(e.prog * 100)} %</b></p>`;
      else if (e.queue.length) {
        const k = e.queue[0],
          T = (DEF[k] || UPG[k]).time;
        h += `<div class="hp"><i class="pr" style="width:${((e.qp / T) * 100).toFixed(1)}%"></i><span>${(DEF[k] || UPG[k]).name}</span></div><div class="qrow">${e.queue
          .slice(1)
          .map((q) => (DEF[q] ? `<img src="${icon(q)}" alt="">` : ''))
          .join('')}</div>`;
      } else if (DEF[e.kind].up)
        h +=
          `<p class="st">${DEF[e.kind].up.map((k) => `${UPG[k].name} : <b>niv. ${lvl(0, k)}</b>`).join(' · ')}</p>` +
          (e.kind === 'depot'
            ? `<p class="st">Charge : <b>${carryAmt(e, 'g')}</b> or · <b>${carryAmt(e, 'w')}</b> bois</p>`
            : '');
      else if (DEF[e.kind].supply) h += `<p class="st">Ravitaillement fourni : <b>+${DEF[e.kind].supply}</b></p>`;
      else if (DEF[e.kind].atk) h += `<p class="st">Attaque <b>${DEF[e.kind].atk}</b> · Portée <b>${DEF[e.kind].rng}</b></p>`;
      else h += `<p class="st">${DEF[e.kind].desc}</p>`;
    }
    return h + '</div>';
  }
  return `<div class="multi">${X.replace('desel"', 'desel" style="position:absolute;top:0;right:0"')}${s
    .slice(0, 24)
    .map((e) => {
      const f = e.hp / e.maxhp;
      return `<button class="mu" data-id="${e.id}" aria-label="${DEF[e.kind].name}"><img src="${icon(e.kind, e.team)}" alt=""><i class="${hpCls(f)}" style="width:${Math.round(f * 30)}px"></i></button>`;
    })
    .join('')}${s.length > 24 ? `<span class="st">+${s.length - 24}</span>` : ''}</div>`;
}
function statusOf(u) {
  const o = u.order;
  if (u.inside) return 'Dans la mine…';
  const c = u.carry ? ` · porte ${u.carry.n} ${u.carry.t === 'g' ? 'or' : 'bois'}` : '';
  switch (o.t) {
    case 'idle':
      return 'Inactif' + c;
    case 'hold':
      return 'Tient la position';
    case 'move':
      return 'En déplacement' + c;
    case 'amove':
      return o.tgt ? 'Au combat' : 'Marche d’attaque';
    case 'attack':
      return 'Attaque ' + DEF[o.tgt.kind].name.toLowerCase();
    case 'gather':
      return (o.mine ? 'Récolte de l’or' : o.tree != null ? 'Coupe du bois' : 'Rapporte') + c;
    case 'build':
      return 'Construit : ' + DEF[o.kind || o.b.kind].name;
  }
  return '';
}
function getCmds() {
  const L = [],
    units = ownUnits(),
    blds = ownBlds();
  const add = (act, o) => L.push({ act, ...o });
  const M = G.mode;
  if (M && M.t === 'place') {
    add('', { svg: 'ok', label: 'Placer', fn: () => confirmPlace(false), go: M.ok });
    add('b.cancel', { svg: 'cancel', label: 'Annuler', fn: cancelMode });
  } else if (M && M.t === 'target') add('b.cancel', { svg: 'cancel', label: 'Annuler', fn: cancelMode });
  else if (units.length) {
    const hasW = units.some((u) => u.kind === 'worker');
    if (G.menu === 'build' && hasW) {
      BUILDABLE.forEach((k, i) => {
        const d = DEF[k];
        add('slot.' + (i + 1), {
          img: icon(k),
          label: costTxt(d.cost),
          poor: !afford(0, d.cost),
          off: !reqMet(0, k),
          fn: () => startPlace(k, ...hooks.place()),
          tip: { n: d.name, c: d.cost, d: d.desc, r: d.req },
        });
      });
      add('slot.' + (BUILDABLE.length + 1), {
        svg: 'back',
        label: 'Retour',
        fn: () => {
          G.menu = 'main';
          refreshUI(true);
        },
      });
    } else {
      add('u.move', {
        svg: 'move',
        label: 'Déplacer',
        fn: () => startTarget('move'),
        tip: { n: 'Déplacer', d: 'Se déplacer sans riposter.' },
      });
      add('u.stop', {
        svg: 'stop',
        label: 'Stop',
        fn: () => {
          units.forEach((u) => {
            clearQ(u);
            setOrder(u, { t: 'idle' });
          });
          refreshUI(true);
        },
        tip: { n: 'Stop', d: 'Annule les ordres en cours.' },
      });
      add('u.attack', {
        svg: 'attack',
        label: 'Attaquer',
        fn: () => startTarget('amove'),
        tip: { n: 'Attaquer', d: 'Avance et combat tout ennemi rencontré.' },
      });
      add('u.hold', {
        svg: 'hold',
        label: 'Tenir',
        fn: () => {
          units.forEach((u) => {
            clearQ(u);
            setOrder(u, { t: 'hold' });
          });
          refreshUI(true);
        },
        tip: { n: 'Tenir la position', d: 'Reste sur place et frappe à portée.' },
      });
      if (hasW) {
        add('u.gather', {
          svg: 'gather',
          label: 'Récolter',
          fn: () => startTarget('gather'),
          tip: { n: 'Récolter', d: 'Choisissez une mine d’or ou un arbre.' },
        });
        add('u.build', {
          svg: 'build',
          label: 'Bâtir',
          fn: () => {
            G.menu = 'build';
            refreshUI(true);
          },
          tip: { n: 'Construire', d: 'Ouvre la liste des bâtiments.' },
        });
        if (units.some((u) => u.carry))
          add('u.return', {
            svg: 'ret',
            label: 'Rapporter',
            fn: () => {
              units.filter((u) => u.carry).forEach((u) => issue(u, { t: 'gather', ph: 'ret' }, G.shiftLock));
              bus.sfx('cmd');
            },
            tip: { n: 'Rapporter', d: 'Ramène la charge au dépôt le plus proche.' },
          });
      }
    }
  } else if (blds.length) {
    const b = blds[0],
      d = DEF[b.kind];
    if (!b.done)
      add('b.cancel', {
        svg: 'cancel',
        label: 'Annuler',
        fn: () => cancelBuilding(b),
        tip: { n: 'Annuler la construction', d: 'Rembourse 75 % du coût.' },
      });
    else {
      for (const k of d.train || []) {
        const u = DEF[k];
        add('b.' + k, {
          img: icon(k),
          label: costTxt(u.cost),
          poor: !afford(0, u.cost),
          off: !reqMet(0, k),
          fn: () =>
            queueAt(
              blds.filter((x) => x.kind === b.kind),
              k,
            ),
          tip: {
            n: u.name,
            c: u.cost,
            s: u.sup,
            d: u.desc + (u.bonus ? ` +1 d’attaque contre : ${DEF[u.bonus].name}.` : ''),
            r: u.req,
            st: `Vie ${u.hp} · Attaque ${u.atk} · Armure ${u.arm} · Portée ${u.rng < 1 ? 1 : u.rng}`,
          },
        });
      }
      for (const k of d.up || []) {
        const lv = lvl(0, k);
        if (researching(0, k) || lv >= UPG[k].max) continue;
        const u = UPG[k],
          c = upCost(0, k);
        add('b.' + k, {
          svg: k,
          label: costTxt(c),
          poor: !afford(0, c),
          fn: () =>
            queueAt(
              blds.filter((x) => x.kind === b.kind),
              k,
            ),
          tip: {
            n: `${u.name}, niveau ${lv + 1}`,
            c,
            d: u.desc + ` Niveau actuel : ${lv}/${u.max}. Chaque niveau coûte 10 % de plus.`,
          },
        });
      }
      if (d.train)
        add('b.rally', {
          svg: 'rally',
          label: 'Ralliement',
          fn: () => startTarget('rally'),
          tip: {
            n: 'Point de ralliement',
            d: 'Les nouvelles unités s’y rendent. Sur une mine ou un arbre, les paysans s’y mettent au travail.',
          },
        });
      if (b.queue.length)
        add('b.cancel', {
          svg: 'cancel',
          label: 'Retirer',
          fn: () => unqueue(b),
          tip: { n: 'Retirer de la file', d: 'Annule le dernier élément et le rembourse.' },
        });
    }
  }
  L.forEach((c, i) => {
    c.key = keys.grid && !(M && M.t === 'place') ? keyOf('slot.' + (i + 1)) : keyOf(c.act);
  });
  return L;
}
let lastCmdH = '',
  lastInfoH = '';
export function resetUI() {
  lastCmdH = lastInfoH = '';
}
export function refreshUI(force) {
  if (!G || G.state !== 'play') return;
  if (G.sel.some((e) => e.dead)) G.sel = G.sel.filter((e) => !e.dead);
  if (G.mode && G.mode.t === 'place' && !ownUnits().some((u) => u.kind === 'worker')) G.mode = null;
  const sp = supply(0);
  $('#vG').textContent = Math.floor(G.res[0][0]);
  $('#vW').textContent = Math.floor(G.res[0][1]);
  $('#vS').textContent = `${sp.used}/${sp.cap}`;
  $('#rS').classList.toggle('warn', sp.used >= sp.cap);
  $('#clock').textContent = fmtT(G.time);
  let idle = 0;
  for (const e of G.ents) if (!e.dead && e.team === 0 && e.kind === 'worker' && e.order.t === 'idle') idle++;
  $('#nIdle').textContent = idle;
  const L = getCmds();
  G.cmdL = L;
  const h = L.map(
    (c, i) =>
      `<button class="cmd${c.poor ? ' poor' : ''}${c.off ? ' off' : ''}${c.go ? ' go' : ''}" data-i="${i}" aria-label="${c.tip ? c.tip.n : c.label}">${c.key ? `<span class="k">${esc(keyName(c.key))}</span>` : ''}${c.img ? `<img src="${c.img}" alt="">` : svg(c.svg)}<span class="lb">${c.label}</span></button>`,
  ).join('');
  if (h !== lastCmdH) {
    $('#cmds').innerHTML = h;
    lastCmdH = h;
    hideTip();
  }
  const ih = infoHTML();
  if (ih !== lastInfoH) {
    $('#info').innerHTML = ih;
    lastInfoH = ih;
  }
  const hint = $('#hint');
  let ht = '';
  if (G.mode && G.mode.t === 'place')
    ht = G.lastTouch
      ? 'Glissez ou touchez pour déplacer le bâtiment, puis ✓ Placer'
      : 'Clic gauche : placer · Maj : en placer plusieurs · Clic droit : annuler';
  else if (G.mode && G.mode.t === 'target')
    ht =
      {
        amove: 'Choisissez la cible ou la destination de l’attaque',
        move: 'Choisissez la destination',
        gather: 'Choisissez une mine d’or ou un arbre',
        rally: 'Choisissez le point de ralliement',
      }[G.mode.cmd] + (G.lastTouch ? ' (la mini-carte marche aussi)' : '');
  else if (G.box) ht = 'Sélection au cadre';
  hint.hidden = !ht;
  if (ht) hint.textContent = ht;
}
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export function setSel(a) {
  G.sel = a;
  G.menu = 'main';
  if (G.mode && G.mode.t === 'target') G.mode = null;
  refreshUI(true);
}
export function blankUI() {
  $('#cmds').innerHTML = '';
  $('#info').innerHTML = '';
  $('#hint').hidden = true;
  resetUI();
}
$('#cmds').addEventListener('click', (e) => {
  const b = e.target.closest('.cmd');
  if (!b || !G) return;
  const c = G.cmdL[+b.dataset.i];
  if (c) c.fn();
});
$('#cmds').addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return;
  const b = e.target.closest('.cmd');
  if (!b) return hideTip();
  const c = G.cmdL[+b.dataset.i];
  if (!c || !c.tip) return hideTip();
  showTip(c, b);
});
$('#cmds').addEventListener('pointerleave', hideTip);
$('#info').addEventListener('click', (e) => {
  if (!G) return;
  if (e.target.closest('[data-desel]')) {
    setSel([]);
    return;
  }
  const m = e.target.closest('.mu');
  if (m) {
    const x = G.byId.get(+m.dataset.id);
    if (x && !x.dead) {
      setSel([x]);
      if (e.detail === 2 || G.lastTouch) hooks.center(x.x, x.y);
    }
  }
});
function showTip(c, el) {
  const t = $('#tip'),
    T = c.tip;
  let h = `<h4>${T.n}${c.key ? ` <span style="color:var(--mute);font-size:12px">(${esc(keyName(c.key))})</span>` : ''}</h4>`;
  if (T.c) h += `<p class="cost">Or ${T.c[0]}${T.c[1] ? ` · Bois ${T.c[1]}` : ''}${T.s ? ` · Ravitaillement ${T.s}` : ''}</p>`;
  if (T.st) h += `<p>${T.st}</p>`;
  h += `<p>${T.d}</p>`;
  if (T.r && !hasBuilt(0, T.r)) h += `<p style="color:var(--bad)">Nécessite : ${DEF[T.r].name}</p>`;
  t.innerHTML = h;
  t.hidden = false;
  const r = el.getBoundingClientRect(),
    tw = t.offsetWidth,
    th = t.offsetHeight;
  t.style.left = Math.max(8, Math.min(innerWidth - tw - 8, r.left + r.width / 2 - tw / 2)) + 'px';
  t.style.top = Math.max(8, r.top - th - 8) + 'px';
}
export function hideTip() {
  $('#tip').hidden = true;
}
export function segInit(id, attr, cur, cb) {
  const seg = $(id);
  seg.querySelectorAll('button').forEach((b) => {
    b.classList.toggle('on', b.dataset[attr] === String(cur));
    b.addEventListener('click', () => {
      seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      cb(b.dataset[attr]);
    });
  });
}

// ---- Réglage des raccourcis ----
let waiting = null;
export const capturing = () => waiting;
function note(t) {
  $('#kNote').textContent = t;
}
function drawKeys() {
  $('#keySeg').innerHTML =
    Object.entries(PRESETS)
      .map(([k, p]) => `<button data-p="${k}" class="${keys.preset === k ? 'on' : ''}">${p.name}</button>`)
      .join('') + (keys.preset === 'perso' ? '<button class="on" disabled>Personnalisé</button>' : '');
  const g = {};
  for (const a of visibleActions()) (g[a.group] ||= []).push(a);
  $('#kGrid').innerHTML =
    Object.entries(g)
      .map(
        ([n, l]) =>
          `<section><h3>${n}</h3>${l
            .map((a) => {
              const k = keyOf(a.id),
                s = shadowed(a.id);
              return `<div class="kr"><span>${a.label}${s.length ? `<small>Masqué dans : ${[...new Set(s.map((x) => (x.group === 'Grille' ? 'menu Bâtir' : x.group.toLowerCase())))].join(', ')}</small>` : ''}</span><button class="kc${waiting === a.id ? ' wait' : ''}${k ? '' : ' none'}" data-a="${a.id}" aria-label="Modifier ${a.label}">${waiting === a.id ? '…' : k ? esc(keyName(k)) : 'Aucune'}</button></div>`;
            })
            .join('')}</section>`,
      )
      .join('') +
    (keys.grid
      ? '<section><h3>Mode grille</h3><p class="st">Chaque bouton du panneau utilise la touche de sa case : une seule disposition à retenir pour les unités, les bâtiments et le menu Bâtir.</p></section>'
      : '');
}
export function openKeys() {
  waiting = null;
  note('Cliquez sur une touche, puis appuyez sur la nouvelle.');
  drawKeys();
  $('#ovKeys').hidden = false;
  $('#kClose').focus();
}
export function closeKeys() {
  waiting = null;
  $('#ovKeys').hidden = true;
  hooks.hideKeys();
  if (G && G.state === 'play') refreshUI(true);
}
export function captureKey(e) {
  if (!waiting) return false;
  e.preventDefault();
  e.stopPropagation();
  if (['Shift', 'Control', 'Alt', 'Meta', 'AltGraph'].includes(e.key)) return true;
  const a = ACTIONS.find((x) => x.id === waiting),
    k = normKey(e);
  if (e.key === 'Escape') {
    waiting = null;
    note('Modification annulée.');
  } else if (e.key === 'Backspace' || e.key === 'Delete') {
    keys.map[a.id] = '';
    bind(a.id, '');
    waiting = null;
    note(`${a.label} : aucune touche.`);
  } else if (RESERVED.test(k)) {
    note(`${keyName(k)} est réservée (groupes, validation ou navigateur). Choisissez-en une autre.`);
    return true;
  } else {
    const c = bind(a.id, k);
    waiting = null;
    note(
      c.length
        ? `${keyName(k)} affectée à « ${a.label} ». Libérée de : ${c.map((x) => x.label).join(', ')}.`
        : `${keyName(k)} affectée à « ${a.label} ».`,
    );
  }
  const id = a.id;
  drawKeys();
  $(`[data-a="${id}"]`)?.focus();
  return true;
}
$('#kGrid').addEventListener('click', (e) => {
  const b = e.target.closest('.kc');
  if (!b) return;
  waiting = b.dataset.a;
  note('Appuyez sur la nouvelle touche. Échap : annuler, Suppr : aucune touche.');
  drawKeys();
  $(`[data-a="${waiting}"]`)?.focus();
});
$('#keySeg').addEventListener('click', (e) => {
  const p = e.target.dataset?.p;
  if (!p) return;
  waiting = null;
  applyPreset(p);
  note(`Profil ${PRESETS[p].name} appliqué.`);
  drawKeys();
});
$('#kReset').addEventListener('click', () => {
  waiting = null;
  applyPreset('azerty');
  note('Profil AZERTY rétabli.');
  drawKeys();
});
$('#kClose').addEventListener('click', closeKeys);
document.querySelectorAll('[data-keys]').forEach((b) => b.addEventListener('click', openKeys));
