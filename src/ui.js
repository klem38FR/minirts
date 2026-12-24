// Interface : panneau, commandes, messages, menus et réglage des raccourcis.
import { TEAM, DEF, UPG, BUILDABLE, TIERS, MILITIA_MAX } from './config.js';
import { G, bus, ME, own } from './sim/state.js';
import { lvl, upCost, armOf, carryAmt, atkOf, supply, missing, reqMet, afford, maxHp, convRefusal, militiaOf } from './sim/core.js';
import { ownUnits, ownBlds, startTarget, cancelMode, startPlace, confirmPlace, queueAt, unqueue, cancelBuilding, researching, simple } from './sim/commands.js';
import { keys, keyOf, keyName, ACTIONS, PRESETS, applyPreset, bind, normKey, RESERVED, MODS } from './keys.js';
import { selectSound } from './audio.js';
export const $ = (s) => document.querySelector(s);
export const coarse = matchMedia('(pointer:coarse)').matches;
let ICONS = {};
export const setIcons = (i) => {
  ICONS = i;
};
const icon = (k, t = ME) => ICONS[k + (k === 'mine' ? 2 : t)] || ICONS[k + 0] || '';
/** Pseudos des deux camps ; contre l'IA, le nom du camp. */
export const names = [null, null];
export const teamName = (t) => esc(names[t] || TEAM[t].name);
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
  repair: '<path d="M14 4l6 6-3 3-6-6zM12 9 4 17l3 3 8-8"/>',
  ground: '<circle cx="12" cy="12" r="7"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>',
  heal: '<path d="M12 20s-7-4.6-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.4-7 10-7 10zM12 9v6M9 12h6"/>',
  convert: '<path d="M12 3v18M7 8h10M5 20c2-2 4-3 7-3s5 1 7 3"/>',
  upConv: '<path d="M12 3v18M7 8h10M5 20c2-2 4-3 7-3s5 1 7 3"/>',
  upHp: '<path d="M12 20s-7-4.6-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.4-7 10-7 10z"/>',
  upFire: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-5 1-9z"/>',
  upArch: '<path d="M4 20h16M6 20V9l6-5 6 5v11M10 20v-6h4v6"/>',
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
    return `<div class="empty"><p class="t">${teamName(ME)}</p><p>${G.lastTouch || coarse ? 'Touchez une unité ou un bâtiment. Appui long puis glisser pour un cadre.' : 'Cliquez sur une unité ou tracez un cadre de sélection.'}</p><p>Paysans inactifs : bouton en haut à droite.</p></div>`;
  const X = '<button class="desel" data-desel="1" aria-label="Désélectionner">✕</button>';
  if (s.length === 1) {
    const e = s[0],
      d = DEF[e.kind],
      f = e.hp / e.maxhp;
    let h = `<div class="one">${X}<div class="head"><img class="por" src="${icon(e.kind, e.team)}" alt=""><div style="min-width:0"><p class="nm">${d.name}</p><p class="sub">${e.kind === 'mine' ? 'Ressource' : teamName(e.team)}</p></div></div>`;
    if (e.kind === 'mine') return h + `<p class="st">Or restant : <b>${Math.max(0, e.gold)}</b></p></div>`;
    if (e.plan) return h + `<p class="st">Plan posé, pas encore commencé. <b>Clic droit</b> avec un paysan pour le construire.</p><p class="st">L’adversaire ne le voit pas.</p></div>`;
    h += `<div class="hp"><i class="${hpCls(f)}" style="width:${Math.max(0, f * 100).toFixed(1)}%"></i><span>${Math.max(0, Math.ceil(e.hp))} / ${e.maxhp}</span></div>`;
    if (!e.isB) {
      const am = armOf(e);
      h += d.air
        ? `<p class="st">Sans arme · Armure <b>${am}</b> · Vue <b>${d.sight}</b></p>`
        : d.heal
        ? `<p class="st">Soin <b>${d.heal}</b> PV/s · Armure <b>${am}</b> · Portée <b>${d.rng}</b></p>`
        : `<p class="st">Attaque <b>${atkOf(e)}</b> · Armure <b>${am}</b> (−${Math.round(100 - 1e4 / (100 + am))} %) · Portée <b>${d.rng < 1 ? 1 : d.rng}</b></p>`;
      if (e.until) h += `<p class="st">Rentre chez lui dans <b>${Math.max(0, Math.ceil(e.until - G.time))} s</b></p>`;
      if (d.heal && own(e) && lvl(ME, 'upConv')) h += `<p class="st">Conversion : <b>${e.rest > G.time ? `dans ${Math.ceil(e.rest - G.time)} s` : 'prête'}</b></p>`;
      if (d.bonus) h += `<p class="st">+1 d’attaque contre : <b>${DEF[d.bonus].name}</b></p>`;
      if (own(e)) h += `<p class="st">${statusOf(e)}</p>`;
    } else if (own(e)) {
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
          `<p class="st">${DEF[e.kind].up.map((k) => `${UPG[k].name} : <b>${UPG[k].max > 1 ? `niv. ${lvl(ME, k)}${UPG[k].grow ? ` (${TIERS[lvl(ME, k)]})` : ''}` : lvl(ME, k) ? 'acquis' : 'à rechercher'}</b>`).join(' · ')}</p>` +
          (e.kind === 'depot'
            ? `<p class="st">Charge : <b>${carryAmt(e, 'g')}</b> or · <b>${carryAmt(e, 'w')}</b> bois</p>`
            : '');
      else if (DEF[e.kind].supply) h += `<p class="st">Ravitaillement fourni : <b>+${DEF[e.kind].supply}</b></p>`;
      else if (DEF[e.kind].atk) h += `<p class="st">Attaque <b>${atkOf(e)}</b> · Portée <b>${DEF[e.kind].rng}</b></p>` + (e.kind === 'tower' ? `<p class="st">Miliciens : <b>${militiaOf(e)}/${MILITIA_MAX}</b></p>` : '');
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
      return (o.rep ? 'Répare : ' : 'Construit : ') + DEF[o.b.kind].name;
    case 'ground':
      return 'Pilonne un point du sol';
    case 'heal':
      return 'Soigne ' + DEF[o.tgt.kind].name.toLowerCase();
    case 'convert':
      return `Convertit ${DEF[o.tgt.kind].name.toLowerCase()} : ${Math.round((o.p / 4) * 100)} %`;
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
      const back = () => add('c.back', { svg: 'back', label: 'Retour', fn: () => { G.menu = 'main'; refreshUI(true); } });
      BUILDABLE.forEach((k, i) => {
        const d = DEF[k];
        if (i === 7) back(); // même disposition que le clavier : E R T Y / F G H J / C V B
        add('c.' + k, {
          line: i === 7,
          img: icon(k),
          label: costTxt(d.cost),
          poor: !afford(ME, d.cost),
          off: !reqMet(ME, k),
          fn: () => startPlace(k, ...hooks.place()),
          tip: { n: d.name, c: d.cost, d: d.desc, r: missing(ME, k) },
        });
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
          simple('stop');
        },
        tip: { n: 'Stop', d: 'Annule les ordres en cours.' },
      });
      if (units.some((u) => u.kind !== 'airship')) add('u.attack', {
        svg: 'attack',
        label: 'Attaquer',
        fn: () => startTarget('amove'),
        tip: { n: 'Attaquer', d: 'Avance et combat tout ennemi rencontré.' },
      });
      add('u.hold', {
        svg: 'hold',
        label: 'Tenir',
        fn: () => {
          simple('hold');
        },
        tip: { n: 'Tenir la position', d: 'Reste sur place et frappe à portée.' },
      });
      if (units.some((u) => u.kind === 'catapult')) add('u.ground', { svg: 'ground', label: 'Tir au sol', fn: () => startTarget('ground'), tip: { n: 'Tirer au sol', d: 'Force le tir sur un point, sans cible. L’impact blesse amis et ennemis : 100 % au centre, 0 % à une case.' } });
      if (units.some((u) => u.kind === 'monk')) {
        add('u.heal', { svg: 'heal', label: 'Soigner', fn: () => startTarget('heal'), tip: { n: 'Soigner', d: 'Choisissez un allié blessé. Au repos, le moine soigne tout seul.' } });
        if (lvl(ME, 'upConv')) add('u.convert', { svg: 'convert', label: 'Convertir', off: units.every((u) => u.kind !== 'monk' || convRefusal(u)), fn: () => startTarget('convert'), tip: { n: 'Convertir', d: '4 secondes à moins de 6 m. Entre 6 et 12 m la jauge attend, au-delà elle est perdue. Repos de 2 minutes ensuite.' } });
      }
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
        add('u.repair', { svg: 'repair', label: 'Réparer', fn: () => startTarget('repair'), tip: { n: 'Réparer', d: 'Choisissez un bâtiment abîmé, ou faites un clic droit dessus. Une réparation complète coûte la moitié du prix.' } });
        if (units.some((u) => u.carry))
          add('u.return', {
            svg: 'ret',
            label: 'Rapporter',
            fn: () => {
              simple('ret');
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
        tip: b.plan ? { n: 'Retirer le plan', d: 'Rembourse la totalité du coût.' } : { n: 'Annuler la construction', d: 'Rembourse 75 % du coût.' },
      });
    else {
      for (const k of d.train || []) {
        const u = DEF[k];
        add('b.' + k, {
          img: icon(k),
          label: costTxt(u.cost),
          poor: !afford(ME, u.cost),
          off: !reqMet(ME, k),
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
            r: missing(ME, k),
            st: u.air ? `Vie ${maxHp(k, ME)} · Vue ${u.sight} · Vole` : u.heal ? `Vie ${maxHp(k, ME)} · Soin ${u.heal} PV/s · Portée ${u.rng}` : `Vie ${maxHp(k, ME)} · Attaque ${u.atk} · Armure ${u.arm} · Portée ${u.rng < 1 ? 1 : u.rng}`,
          },
        });
      }
      for (const k of d.up || []) {
        const lv = lvl(ME, k);
        if (researching(ME, k) || lv >= UPG[k].max) continue;
        const u = UPG[k],
          c = upCost(ME, k);
        add('b.' + k, {
          svg: k,
          label: costTxt(c),
          poor: !afford(ME, c),
          fn: () =>
            queueAt(
              blds.filter((x) => x.kind === b.kind),
              k,
            ),
          tip: {
            n: u.max > 1 ? `${u.name}, niveau ${lv + 1}` : u.name,
            c,
            d: u.desc + (u.max > 1 ? ` Niveau actuel : ${lv}/${u.max}. Chaque niveau coûte ${Math.round(((u.grow || 1.1) - 1) * 100)} % de plus.` : ' Recherche unique.') + (u.grow ? ` Aspect : ${TIERS[lv + 1]}.` : ''),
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
  for (const c of L) c.key = keyOf(c.act);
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
  const sp = supply(ME);
  $('#vG').textContent = Math.floor(G.res[ME][0]);
  $('#vW').textContent = Math.floor(G.res[ME][1]);
  $('#vS').textContent = `${sp.used}/${sp.cap}`;
  $('#rS').classList.toggle('warn', sp.used >= sp.cap);
  $('#clock').textContent = fmtT(G.time);
  let idle = 0;
  for (const e of G.ents) if (!e.dead && own(e) && e.kind === 'worker' && e.order.t === 'idle') idle++;
  $('#nIdle').textContent = idle;
  const L = getCmds();
  G.cmdL = L;
  const h = L.map(
    (c, i) =>
      `<button class="cmd${c.poor ? ' poor' : ''}${c.off ? ' off' : ''}${c.go ? ' go' : ''}${c.line ? ' line' : ''}" data-i="${i}" aria-label="${c.tip ? c.tip.n : c.label}">${c.key ? `<span class="k">${esc(keyName(c.key))}</span>` : ''}${c.img ? `<img src="${c.img}" alt="">` : svg(c.svg)}<span class="lb">${c.label}</span></button>`,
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
      : G.mode.kind === 'bridge'
      ? 'Clic ou glisser sur l’eau, depuis la rive : poser des travées · Clic droit : terminer'
      : `Clic gauche : placer · ${keyName(keyOf('mod.queue'))} : en placer plusieurs · Clic droit : annuler`;
  else if (G.mode && G.mode.t === 'target')
    ht =
      {
        amove: 'Choisissez la cible ou la destination de l’attaque',
        move: 'Choisissez la destination',
        gather: 'Choisissez une mine d’or ou un arbre',
        rally: 'Choisissez le point de ralliement',
        heal: 'Choisissez l’allié à soigner',
        repair: 'Choisissez le bâtiment à réparer',
        ground: 'Choisissez le point à pilonner',
        convert: 'Choisissez l’unité ennemie à convertir',
      }[G.mode.cmd] + (G.lastTouch ? ' (la mini-carte marche aussi)' : '');
  else if (G.box) ht = 'Sélection au cadre';
  hint.hidden = !ht;
  if (ht) hint.textContent = ht;
}
export const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export function setSel(a) {
  if (a.length) { bus.act(); selectSound(a); }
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
  if (T.r) h += `<p style="color:var(--bad)">Nécessite : ${T.r}</p>`;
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
const note = (t) => { $('#kNote').textContent = t; };
function drawKeys() {
  $('#keySeg').innerHTML = Object.entries(PRESETS).map(([k, p]) => `<button data-p="${k}" class="${keys.preset === k ? 'on' : ''}">${p.name}</button>`).join('') + (keys.preset === 'perso' ? '<button class="on" disabled>Personnalisé</button>' : '');
  const g = {};
  for (const a of ACTIONS) (g[a.group] ||= []).push(a);
  $('#kGrid').innerHTML = Object.entries(g).map(([n, l]) => `<section><h3>${n}</h3>${l.map((a) => { const k = keyOf(a.id), w = waiting === a.id; return `<div class="kr"><span>${a.label}</span><button class="kc${w ? ' wait' : ''}${k ? '' : ' none'}" data-a="${a.id}" aria-label="Modifier ${a.label}, touche actuelle ${esc(keyName(k)) || 'aucune'}">${w ? '…' : k ? esc(keyName(k)) : 'Aucune'}</button></div>`; }).join('')}</section>`).join('');
}
export function openKeys() { waiting = null; note('Cliquez sur une touche, puis appuyez sur la nouvelle.'); drawKeys(); $('#ovKeys').hidden = false; $('#kClose').focus(); }
export function closeKeys() { waiting = null; $('#ovKeys').hidden = true; hooks.hideKeys(); if (G && G.state === 'play') refreshUI(true); }
export function captureKey(e) {
  if (!waiting) return false;
  e.preventDefault(); e.stopPropagation();
  const a = ACTIONS.find((x) => x.id === waiting), m = MODS[e.key], done = (t) => { waiting = null; note(t); drawKeys(); $(`[data-a="${a.id}"]`)?.focus(); };
  if (a.mod) {
    if (!m) return e.key === 'Escape' ? done('Modification annulée.') : note('Choisissez Maj, Ctrl ou Alt pour cette touche à maintenir.');
    const c = bind(a.id, m);
    return done(c.length ? `${keyName(m)} affectée. Libérée de : ${c.map((x) => x.label).join(', ')}.` : `${keyName(m)} affectée à « ${a.label} ».`);
  }
  if (m || e.key === 'AltGraph') return;
  if (e.key === 'Escape' && a.id !== 'sys.cancel') return done('Modification annulée.');
  if (e.key === 'Delete') { bind(a.id, ''); return done(`${a.label} : aucune touche.`); }
  const k = normKey(e);
  if (RESERVED.test(k)) return note(`${keyName(k)} est réservée par le navigateur. Choisissez-en une autre.`);
  const c = bind(a.id, k);
  done(c.length ? `${keyName(k)} affectée à « ${a.label} ». Libérée de : ${c.map((x) => x.label).join(', ')}.` : `${keyName(k)} affectée à « ${a.label} ».`);
}
$('#kGrid').addEventListener('click', (e) => { const b = e.target.closest('.kc'); if (!b) return; waiting = b.dataset.a; note('Appuyez sur la nouvelle touche. Échap : annuler, Suppr : aucune touche.'); drawKeys(); $(`[data-a="${waiting}"]`)?.focus(); });
$('#keySeg').addEventListener('click', (e) => { const p = e.target.dataset?.p; if (!p) return; waiting = null; applyPreset(p); note(`Profil ${PRESETS[p].name} appliqué.`); drawKeys(); });
$('#kReset').addEventListener('click', () => { waiting = null; applyPreset('azerty'); note('Profil AZERTY rétabli.'); drawKeys(); });
$('#kClose').addEventListener('click', closeKeys);
document.querySelectorAll('[data-keys]').forEach((b) => b.addEventListener('click', openKeys));
