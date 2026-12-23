// Multijoueur en local, sans Cloudflare : sert index.html et la même logique de salon que le Worker.
// Usage : npm run dev:multi   puis http://localhost:8787 dans deux onglets.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import * as core from '../worker/room-core.js';
import { newCode, CODE } from '../worker/code.js';

const rooms = new Map(), atts = new WeakMap();
function room(code) {
  let r = rooms.get(code);
  if (r) return r;
  const socks = new Set(), members = new Map();
  let host = null;
  r = { socks, members, ad: {
    sockets: () => [...socks], att: (s) => atts.get(s) || null, setAtt: (s, a) => atts.set(s, a),
    send: (s, t) => { if (s.readyState === 1) s.send(t); }, close: (s, c, w) => s.close(c, w),
    getHost: async () => host, setHost: async (p) => { host = p; }, getMember: async (p) => members.get(p) ?? null,
    setMember: async (p, m) => { if (m) members.set(p, m); else members.delete(p); }, listMembers: async () => [...members],
  } };
  rooms.set(code, r);
  return r;
}
export function start(port = 8787) {
  const http = createServer(async (req, res) => {
    const { pathname: p } = new URL(req.url, 'http://x'), json = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (p === '/api/health') return json({ ok: true, game: 'minirts' });
    if (p === '/api/rooms' && req.method === 'POST') return json({ code: newCode() }, 201);
    const m = p.match(/^\/api\/rooms\/([^/]+)$/);
    if (m) return CODE.test(m[1]) ? json(await core.info(room(m[1]).ad)) : json({ error: 'code invalide' }, 400);
    if (p === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(await readFile(new URL('../index.html', import.meta.url))); }
    res.writeHead(404); res.end();
  });
  const wss = new WebSocketServer({ noServer: true });
  http.on('upgrade', (req, sock, head) => {
    const u = new URL(req.url, 'http://x'), c = u.pathname.match(/^\/ws\/([^/]+)$/)?.[1];
    if (!c || !CODE.test(c)) return sock.destroy();
    const r = room(c);
    wss.handleUpgrade(req, sock, head, async (ws) => {
      const a = await core.admit(r.ad, Object.fromEntries(u.searchParams));
      if (!a.ok) return ws.close(4000 + a.status, a.msg);
      atts.set(ws, a.att); r.socks.add(ws);
      ws.on('message', (d, bin) => core.onMessage(r.ad, ws, bin ? d : d.toString()));
      ws.on('close', async (code) => { await core.onClose(r.ad, ws, code); r.socks.delete(ws); });
      await core.joined(r.ad, ws, a);
    });
  });
  return new Promise((ok) => http.listen(port, () => ok(http)));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const p = +process.argv[2] || 8787; await start(p); console.log(`Terres de Braise : http://localhost:${p}`); }
