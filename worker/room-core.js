// Logique d'un salon à deux joueurs, indépendante de Cloudflare (même principe que puzzle-multi).
// Utilisée par le Durable Object (worker/room.js) et par le serveur local (tools/dev-server.mjs).
//
// Le salon ne simule rien : il gère les deux places, désigne l'hôte et relaie les messages.
// Le champ d des messages est opaque : le navigateur de l'hôte fait foi pour la partie.
//
// Différence avec puzzle-multi : quand la connexion de l'hôte coupe, son rôle n'est PAS transmis,
// car lui seul détient la partie. Sa place est gardée GRACE ms. Le rôle ne passe à l'autre
// joueur que si l'hôte part volontairement ou ne revient pas.
//
// L'adaptateur ad fournit : sockets(), att(s), setAtt(s,a), send(s,str), close(s,code,raison),
//   getHost(), setHost(pid|null), getMember(pid), setMember(pid,m|null), listMembers()  (async pour les 5 derniers)
export const MAX_PLAYERS = 2;
export const MAX_MSG = 400_000; // caractères
export const GRACE = 120_000; // place gardée après une coupure
const DAY = 86_400_000, RATE = 60, BURST = 240;
const buckets = new Map();

export function cleanName(s) {
  // Retire balises, contrôles et inversions du sens d'écriture.
  return String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20).trim() || 'Joueur';
}
const rnd = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => (b % 36).toString(36)).join('');
const fresh = (m, now) => m && !(m.gone && now - m.gone > GRACE) && now - m.at < DAY;
const live = (ad) => ad.sockets().filter((s) => ad.att(s));
const find = (ad, pid) => (pid && live(ad).find((s) => ad.att(s).pid === pid)) || null;
const list = (ad) => live(ad).map((s) => { const a = ad.att(s); return { pid: a.pid, name: a.name }; });
function cast(ad, o, except) { const t = JSON.stringify(o); for (const s of live(ad)) if (ad.att(s).pid !== except) ad.send(s, t); }
function take(pid) {
  const now = Date.now(), b = buckets.get(pid) || { n: BURST, t: now };
  b.n = Math.min(BURST, b.n + ((now - b.t) / 1000) * RATE);
  b.t = now;
  buckets.set(pid, b);
  return b.n >= 1 && (b.n--, true);
}
/** Places prises : joueurs présents, plus joueurs coupés dont la place est encore gardée. */
async function held(ad, now, except) {
  const s = new Set(live(ad).map((x) => ad.att(x).pid));
  for (const [pid, m] of await ad.listMembers()) if (fresh(m, now)) s.add(pid);
  s.delete(except);
  return s.size;
}
export async function info(ad) { return { players: await held(ad, Date.now()), max: MAX_PLAYERS }; }

export async function admit(ad, q = {}) {
  const now = Date.now(), here = new Set(live(ad).map((s) => ad.att(s).pid));
  for (const [pid, m] of await ad.listMembers()) if (!here.has(pid) && !fresh({ ...m, gone: m.gone || now }, now)) await ad.setMember(pid, null);
  if (typeof q.pid === 'string' && typeof q.tok === 'string' && q.pid && q.tok) {
    const m = await ad.getMember(q.pid);
    if (fresh(m, now) && m.tok === q.tok) return { ok: true, back: true, replace: find(ad, q.pid), att: { pid: q.pid, name: m.name, at: m.at, tok: m.tok } };
  }
  if ((await held(ad, now)) >= MAX_PLAYERS) return { ok: false, status: 403, msg: 'Salon complet' };
  return { ok: true, back: false, att: { pid: 'p' + rnd(10), name: cleanName(q.name), at: now, tok: rnd(24) } };
}
export async function joined(ad, sock, a = {}) {
  if (a.replace && a.replace !== sock) { ad.setAtt(a.replace, null); ad.close(a.replace, 4001, 'remplacée'); }
  const me = ad.att(sock), now = Date.now();
  await ad.setMember(me.pid, { tok: me.tok, at: me.at, name: me.name });
  let host = await ad.getHost();
  if (!host || (host !== me.pid && !find(ad, host) && !fresh(await ad.getMember(host), now))) await ad.setHost((host = me.pid));
  ad.send(sock, JSON.stringify({ t: 'welcome', you: me.pid, tok: me.tok, back: !!a.back, host, players: list(ad) }));
  cast(ad, { t: 'join', pid: me.pid, name: me.name, back: !!a.back }, me.pid);
}
export async function onMessage(ad, sock, raw) {
  if (raw === 'ping') return ad.send(sock, 'pong');
  if (typeof raw !== 'string') return ad.close(sock, 1003, 'texte uniquement');
  if (raw.length > MAX_MSG) return ad.close(sock, 1009, 'message trop gros');
  const me = ad.att(sock);
  if (!me) return;
  if (!take(me.pid)) return ad.close(sock, 4008, 'trop de messages');
  let m;
  try { m = JSON.parse(raw); } catch { return; }
  if (!m || typeof m !== 'object' || Array.isArray(m)) return;
  if (m.d !== undefined) return cast(ad, { t: 'msg', from: me.pid, d: m.d }, me.pid);
  if (typeof m.name === 'string') {
    const name = cleanName(m.name);
    if (name === me.name) return;
    ad.setAtt(sock, { ...me, name });
    await ad.setMember(me.pid, { tok: me.tok, at: me.at, name });
    return cast(ad, { t: 'name', pid: me.pid, name });
  }
  // Expulsion : réservée à l'hôte. Libère aussi la place d'un joueur coupé.
  if (typeof m.kick === 'string') {
    if ((await ad.getHost()) !== me.pid || m.kick === me.pid) return;
    const s = find(ad, m.kick);
    await ad.setMember(m.kick, null);
    if (s) { ad.send(s, JSON.stringify({ t: 'kicked' })); ad.setAtt(s, null); ad.close(s, 4003, 'expulsé par l’hôte'); }
    cast(ad, { t: 'leave', pid: m.kick, kicked: true });
  }
}
/** code 1000 : départ volontaire. Tout autre code : coupure, la place est gardée. */
export async function onClose(ad, sock, code) {
  const me = ad.att(sock);
  if (!me) return;
  buckets.delete(me.pid);
  ad.setAtt(sock, null);
  const quit = code === 1000;
  await ad.setMember(me.pid, quit ? null : { tok: me.tok, at: me.at, name: me.name, gone: Date.now() });
  cast(ad, { t: 'leave', pid: me.pid, wait: quit ? 0 : GRACE });
  if (quit && (await ad.getHost()) === me.pid) {
    const next = live(ad)[0], pid = next ? ad.att(next).pid : null;
    await ad.setHost(pid);
    if (pid) cast(ad, { t: 'host', pid });
  }
}
