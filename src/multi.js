// Partie à deux : salon, départ, pause commune, coupures. L'hôte fait foi, l'invité affiche et commande.
import { G, bus, ME, setMe, vis } from './sim/state.js';
import { createGame } from './sim/world.js';
import { exec } from './sim/commands.js';
import { RoomLink } from './net/room.js';
import { HostSync, hostEvents, applyStart, applySnap, SNAP_EVERY } from './net/sync.js';
import { cleanName } from '../worker/room-core.js';
import { CODE } from '../worker/code.js';
import { $, msg, names, esc } from './ui.js';
import { apm } from './apm.js';
import { packStats } from './sim/stats.js';

let link = null, sync = null, ev = null, seed = 0, ready = false, ticks = 0, apmT = 0, foeApm = [0, 0], app = null, waitT = null, dropped = false;
const ses = { get() { try { return JSON.parse(sessionStorage.getItem('tdb-salon') || 'null'); } catch { return null; } }, set(v) { try { v ? sessionStorage.setItem('tdb-salon', JSON.stringify(v)) : sessionStorage.removeItem('tdb-salon'); } catch { /* indisponible */ } } };
const playing = () => G && G.mp && G.state === 'play';
export const multi = {
  get on() { return !!link; },
  get inGame() { return !!link && playing(); },
  get host() { return !!link?.isHost; },
  get foeApm() { return foeApm; },

  /** app : { enter(), menu(), end(gagnant, infos), pseudo(), pause(on, par) } fournis par main.js */
  async init(a) {
    app = a;
    const code = (new URLSearchParams(location.search).get('salon') || '').toUpperCase(), s = ses.get();
    if (!location.protocol.startsWith('http')) return offline('Le jeu à deux demande la version en ligne : cette page est ouverte comme un simple fichier.');
    try { const r = await fetch('/api/health', { cache: 'no-store' }); if (!r.ok || (await r.json()).game !== 'minirts') throw 0; } catch { return offline('Le serveur de salons ne répond pas. Le jeu solo reste disponible.'); }
    $('#mpOn').hidden = false;
    if (s && CODE.test(s.code) && (!code || code === s.code)) enter(s.code, s);
    else if (CODE.test(code)) { $('#mpCode').value = code; $('#mpNote').textContent = 'Vous êtes invité dans un salon. Choisissez votre pseudo, puis rejoignez-le.'; $('#mpJoin').focus(); }
  },
  /** Après chaque pas de simulation chez l'hôte. */
  tick() { if (sync && playing() && ++ticks % SNAP_EVERY === 0 && link.ready && link.other) link.send(sync.snapshot()); },
  frame(dt) {
    if (!this.inGame || this.host || (apmT += dt) < 5) return;
    apmT = 0; link.send({ k: 'apm', a: apm.avg, b: apm.peak });
  },
  pause(on) {
    if (this.host) { setPause(on, app.pseudo()); link.send({ k: 'p', on, by: app.pseudo() }); } else link.send({ k: 'p', on });
  },
  rename(n) { if (link) { link.rename(n); drawLobby(); if (G) names[ME] = n; } },
  ended(w) { if (link && sync) { link.send(finale(w)); sync = null; } },
  lobby() { ready = false; if (this.host) link.send({ k: 'lobby' }); else link.send({ k: 'ready', v: false }); showLobby(); },
  // L'hôte qui abandonne laisse à l'invité la victoire et le bilan : la partie n'existe que chez lui.
  quit() { if (sync && playing() && link?.other) link.send({ ...finale(1), quit: 1 }); leave(); },
};
const finale = (w) => ({ k: 'end', w, ...packStats(), T: G.time, apm: [[apm.avg, apm.peak], foeApm] });
function offline(t) { $('#mpOff').hidden = false; $('#mpOff').textContent = t; }
const on = {
  welcome(back) {
    ses.set({ code: link.code, pid: link.pid, tok: link.tok });
    dropped = false;
    if (playing()) {
      if (link.isHost) { if (link.other) resend(); }
      wait(link.other ? null : { name: names[1 - ME] || 'L’adversaire' });
    } else { if (link.isHost) link.send({ k: 'lobby' }); showLobby(); }
  },
  join(p) {
    if (playing()) {
      names[1 - ME] = p.name;
      if (link.isHost) resend();
      wait(null); msg(`${p.name} est de retour.`, 'good');
      return;
    }
    ready = false; drawLobby();
    if (link.isHost) link.send({ k: 'lobby' });
  },
  leave(p) {
    if (playing()) {
      if (p.wait) wait({ name: p.name || 'L’adversaire' }); else forfeit(p.name);
      return;
    }
    ready = false; drawLobby(p.wait ? `${p.name || 'L’autre joueur'} a perdu sa connexion. Sa place est gardée 2 minutes.` : `${p.name || 'L’autre joueur'} a quitté le salon.`);
  },
  name(m) { if (playing()) names[m.pid === link.pid ? ME : 1 - ME] = m.name; drawLobby(); },
  host() { drawLobby(); },
  down() { if (playing()) wait({ self: true }); else drawLobby('Connexion perdue, nouvelle tentative…'); },
  lost(why) { const g = playing(); leave(); if (g) app.menu(); lobbyNote(why); },
  msg: (d) => (link.isHost ? fromGuest(d) : fromHost(d)),
};
function fromGuest(d) {
  if (d.k === 'c') { if (playing()) exec(1, d.c); }
  else if (d.k === 'p' && playing()) { const by = link.other?.name || 'Joueur 2'; setPause(!!d.on, by); link.send({ k: 'p', on: !!d.on, by }); }
  else if (d.k === 'ready') { ready = !!d.v; drawLobby(); }
  else if (d.k === 'apm') foeApm = [d.a | 0, d.b | 0];
}
function fromHost(d) {
  if (d.k === 's') { if (playing() && G.remote) applySnap(d, performance.now()); }
  else if (d.k === 'start') {
    if (typeof d.t !== 'string') return;
    const keep = playing() && G.remote ? { homeYaw: G.homeYaw, groups: {} } : null;
    setMe(1); applyStart(d, performance.now());
    names[1] = app.pseudo(); names[0] = link.other?.name || 'Hôte';
    if (!keep) { apm.reset(); apmT = 0; }
    app.enter(!!keep);
    if (d.p) setPause(true, d.p.by);
  } else if (d.k === 'p') { if (playing()) setPause(!!d.on, cleanName(d.by)); }
  else if (d.k === 'end') { if (playing()) { if (d.st) G.stats = d.st; if (d.hist) G.hist = d.hist; G.time = +d.T || G.time; foeApm = d.apm?.[0] || [0, 0]; app.end(d.w ? 1 : 0, d.quit ? `${names[0] || 'L’hôte'} a abandonné la partie.` : undefined); } }
  else if (d.k === 'lobby') { ready = false; if (playing()) { app.menu(); lobbyNote('L’hôte a interrompu la partie.'); } if (!G || G.state !== 'end') showLobby(); }
}
function start() {
  if (!link?.isHost || !link.other || !ready) return;
  seed = (Math.random() * 2 ** 31) | 0;
  setMe(0); createGame('normal', seed, 'play', true);
  names[0] = app.pseudo(); names[1] = link.other.name;
  sync = new HostSync(); ev = hostEvents(sync); ticks = 0; foeApm = [0, 0]; apm.reset();
  link.send(sync.start(seed));
  app.enter(false);
}
function resend() { if (!sync) return; const m = sync.start(seed); if (G.paused) m.p = { by: G.pauseBy || '' }; link.send(m); }
/** Événement de simulation destiné au camp 1 (hôte uniquement). */
export const remote = (name, ...a) => { if (sync && G.mp) ev[name](...a); };
export const sendCmd = (c) => link?.send({ k: 'c', c });

function setPause(v, by) {
  if (!playing()) return;
  const was = G.paused; G.paused = v; G.pauseBy = by;
  app.pause(v, by);
  if (was !== v) { if (!v) msg(`Partie reprise par ${by}.`); }
}
// ---- attente d'un joueur coupé ----
function wait(w) {
  clearInterval(waitT); G.wait = w; $('#ovWait').hidden = !w;
  if (!w) return;
  const end = Date.now() + 120e3;
  const draw = () => {
    const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    $('#wT').textContent = w.self ? 'Connexion perdue' : `${w.name} est déconnecté`;
    $('#wL').textContent = w.self ? 'Reconnexion en cours. La partie est suspendue pour les deux joueurs.' : s ? `La partie est suspendue. Sa place est gardée encore ${s} s.` : 'Le délai est écoulé. Vous pouvez terminer la partie, ou continuer d’attendre.';
    $('#wEnd').hidden = w.self || s > 0;
    if (!s) clearInterval(waitT);
  };
  draw(); waitT = setInterval(draw, 1000);
}
function forfeit(name) { wait(null); G.state = 'end'; sync = null; app.end(ME, `${name || 'Votre adversaire'} a abandonné la partie.`); }
// ---- salon ----
function lobbyNote(t) { $('#mpNote').textContent = t || ''; $('#lNote').textContent = t || ''; }
function showLobby() { if (!link) return; for (const o of ['#ovMenu', '#ovEnd', '#ovPause', '#ovWait']) $(o).hidden = true; $('#ovLobby').hidden = false; drawLobby(''); }
function drawLobby(note) {
  if (!link) return;
  if (note !== undefined) lobbyNote(note);
  const h = link.isHost, o = link.other, row = (n, t, tag) => `<li><i class="${t ? 'rd' : 'bl'}"></i><b>${esc(n)}</b><span>${tag}</span></li>`, me = app.pseudo();
  $('#lCode').textContent = link.code;
  $('#lList').innerHTML = row(me, !h, (h ? 'Hôte' : ready ? 'Prêt' : 'Invité') + ' · vous') + (o ? row(o.name, h, h ? (ready ? 'Prêt' : 'Pas encore prêt') : 'Hôte') : '<li class="none">En attente du second joueur…</li>');
  $('#lGo').textContent = h ? 'Lancer la partie' : ready ? 'Je ne suis plus prêt' : 'Je suis prêt';
  $('#lGo').disabled = h ? !(o && ready) : !o;
  $('#lKick').hidden = !(h && o);
  $('#lHelp').textContent = h ? (o ? (ready ? 'Tout est prêt.' : `${o.name} doit cliquer sur « Je suis prêt ».`) : 'Envoyez le lien ou le code à votre adversaire. Gardez cette page ouverte : la partie est hébergée chez vous.') : 'L’hôte lance la partie quand vous êtes prêt.';
}
function setUrl(code) { const q = new URLSearchParams(location.search); code ? q.set('salon', code) : q.delete('salon'); history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '')); }
function enter(code, resume) {
  link?.close(); link = new RoomLink(on); ready = false;
  setUrl(code);
  link.open(code, app.pseudo(), resume);
  showLobby(); lobbyNote('Connexion au salon…');
}
function leave() { clearInterval(waitT); $('#ovWait').hidden = true; $('#ovLobby').hidden = true; link?.close(); link = sync = null; ses.set(null); setUrl(null); $('#ovMenu').hidden = false; }
const fail = lobbyNote;
$('#mpNew').addEventListener('click', async () => { $('#mpNew').disabled = true; try { const r = await fetch('/api/rooms', { method: 'POST' }), { code } = await r.json(); if (!CODE.test(code)) throw 0; enter(code); } catch { fail('Impossible de créer le salon. Réessayez dans un instant.'); } $('#mpNew').disabled = false; });
async function join() {
  let v = $('#mpCode').value.toUpperCase().replace(/[^A-Z]/g, ''); v = `${v.slice(0, 3)}-${v.slice(3)}`;
  if (!CODE.test(v)) return fail('Le code comporte 6 lettres, par exemple KLM-PRS.');
  try { const i = await (await fetch('/api/rooms/' + v)).json(); if (!i.players) return fail('Aucun salon ouvert avec ce code.'); if (i.players >= i.max) return fail('Ce salon est complet.'); } catch { return fail('Le serveur de salons ne répond pas.'); }
  enter(v);
}
$('#mpJoin').addEventListener('click', join);
$('#mpCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
$('#lGo').addEventListener('click', () => { if (link.isHost) start(); else { ready = !ready; link.send({ k: 'ready', v: ready }); drawLobby(); } });
$('#lKick').addEventListener('click', () => { if (link.other) link.raw({ kick: link.other.pid }); });
$('#lQuit').addEventListener('click', leave);
$('#wEnd').addEventListener('click', () => forfeit(names[1 - ME]));
$('#wQuit').addEventListener('click', () => { leave(); app.menu(); });
for (const [b, f] of [['#lLink', () => `${location.origin}${location.pathname}?salon=${link.code}`], ['#lCopy', () => link.code]])
  $(b).addEventListener('click', async () => { const t = f(); try { await navigator.clipboard.writeText(t); lobbyNote('Copié.'); } catch { lobbyNote(t); } });
