// Point d'entrée du Worker minirts. Le jeu est servi en fichier statique ;
// le Worker ne reçoit que /api/* et /ws/* (run_worker_first dans wrangler.jsonc).
import { newCode, CODE } from './code.js';
export { Room } from './room.js';

function roomFor(env, raw) {
  let code;
  try { code = decodeURIComponent(raw).toUpperCase(); } catch { return null; }
  return CODE.test(code) ? env.ROOM.getByName(code) : null;
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname;
    if (path === '/api/health') return Response.json({ ok: true, game: 'minirts' });
    if (path === '/api/rooms' && request.method === 'POST') return Response.json({ code: newCode() }, { status: 201 });
    let m = path.match(/^\/api\/rooms\/([^/]+)$/);
    if (m) { const r = roomFor(env, m[1]); return r ? r.fetch(request) : Response.json({ error: 'code invalide' }, { status: 400 }); }
    m = path.match(/^\/ws\/([^/]+)$/);
    if (m) {
      // Seules les pages servies par ce même site ouvrent un salon.
      const origin = request.headers.get('Origin');
      if (origin && origin !== url.origin) return new Response('Origine refusée', { status: 403 });
      const r = roomFor(env, m[1]);
      return r ? r.fetch(request) : new Response('Code invalide', { status: 400 });
    }
    if (path.startsWith('/api/') || path.startsWith('/ws/')) return new Response('Introuvable', { status: 404 });
    return env.ASSETS.fetch(request);
  },
};
