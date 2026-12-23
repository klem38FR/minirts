import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../worker/room-core.js';
import { newCode, CODE } from '../worker/code.js';

function fake() {
  const socks = [], atts = new Map(), members = new Map();
  let host = null;
  const ad = { sockets: () => socks.filter((s) => s.open), att: (s) => atts.get(s) || null, setAtt: (s, a) => atts.set(s, a), send: (s, t) => s.in.push(t === 'pong' ? t : JSON.parse(t)), close: (s, c) => { s.open = false; s.code = c; },
    getHost: async () => host, setHost: async (p) => { host = p; }, getMember: async (p) => members.get(p) ?? null, setMember: async (p, m) => { if (m) members.set(p, m); else members.delete(p); }, listMembers: async () => [...members] };
  const join = async (q) => { const a = await core.admit(ad, q); if (!a.ok) return null; const s = { open: true, in: [] }; socks.push(s); atts.set(s, a.att); await core.joined(ad, s, a); return s; };
  const leave = async (s, code) => { await core.onClose(ad, s, code); s.open = false; };
  const w = (s) => s.in.find((m) => m.t === 'welcome');
  return { ad, join, leave, w, members, host: () => host };
}
const say = (r, s, o) => core.onMessage(r.ad, s, JSON.stringify(o)), last = (s) => s.in.at(-1);

test('codes de salon valides', () => { for (let i = 0; i < 200; i++) assert.match(newCode(), CODE); });
test('deux places, le premier est l’hôte, un troisième est refusé', async () => {
  const r = fake(), a = await r.join({ name: 'Klem' }), b = await r.join({ name: 'Momo' });
  assert.equal(r.host(), r.w(a).you); assert.equal(r.w(b).host, r.w(a).you);
  assert.deepEqual(r.w(b).players.map((p) => p.name), ['Klem', 'Momo']);
  assert.equal(await r.join({ name: 'X' }), null);
});
test('relais et pseudo, balises retirées', async () => {
  const r = fake(), a = await r.join({ name: 'A' }), b = await r.join({ name: 'B' });
  await say(r, b, { d: { k: 'c' } }); assert.deepEqual(last(a), { t: 'msg', from: r.w(b).you, d: { k: 'c' } });
  await say(r, b, { name: ' <b>Jehanne\u202e</b> ' }); assert.equal(last(a).name, 'bJehanne/b');
});
test('coupure : place et rôle d’hôte gardés, retour avec le jeton', async () => {
  const r = fake(), a = await r.join({ name: 'A' }), b = await r.join({ name: 'B' }), id = r.w(a);
  await r.leave(a, 1006);
  assert.equal(last(b).wait, core.GRACE); assert.equal(r.host(), id.you);
  assert.equal(await r.join({ name: 'Intrus' }), null);
  assert.equal(await r.join({ pid: id.you, tok: 'faux' }), null);
  const a2 = await r.join({ pid: id.you, tok: id.tok });
  assert.equal(r.w(a2).back, true); assert.equal(r.w(a2).host, id.you); assert.equal(last(b).back, true);
});
test('place expirée : libérée, le rôle passe à l’arrivant', async () => {
  const r = fake(), a = await r.join({ name: 'A' }), p = r.w(a).you;
  await r.leave(a, 1006); r.members.get(p).gone -= core.GRACE + 1000;
  const c = await r.join({ name: 'C' });
  assert.equal(r.host(), r.w(c).you);
});
test('départ volontaire de l’hôte : l’autre devient hôte', async () => {
  const r = fake(), a = await r.join({}), b = await r.join({});
  await r.leave(a, 1000); assert.equal(r.host(), r.w(b).you); assert.equal(last(b).t, 'host');
});
test('expulsion réservée à l’hôte', async () => {
  const r = fake(), a = await r.join({}), b = await r.join({});
  await say(r, b, { kick: r.w(a).you }); assert.ok(a.open);
  await say(r, a, { kick: r.w(b).you }); assert.equal(b.code, 4003); assert.ok(await r.join({ name: 'N' }));
});
test('débit et taille limités', async () => {
  const r = fake(), a = await r.join({});
  for (let i = 0; i < 400 && a.open; i++) await say(r, a, { d: 1 });
  assert.equal(a.code, 4008);
});
