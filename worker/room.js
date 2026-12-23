import { DurableObject } from 'cloudflare:workers';
import * as core from './room-core.js';

// Un salon = un Durable Object (stockage SQLite, compatible avec le plan gratuit).
// Hibernation : le salon dort entre deux messages sans couper les joueurs. Ce qui doit survivre
// est dans le stockage (hôte, places) et dans les attachements des sockets. Aucune partie n'est stockée.
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const st = ctx.storage;
    this.ad = {
      sockets: () => ctx.getWebSockets(),
      att: (s) => { try { return s.deserializeAttachment() || null; } catch { return null; } },
      setAtt: (s, a) => { try { s.serializeAttachment(a); } catch { /* socket fermée */ } },
      send: (s, str) => { try { s.send(str); } catch { /* socket fermée */ } },
      close: (s, c, r) => { try { s.close(c, r); } catch { /* socket fermée */ } },
      getHost: async () => (await st.get('host')) ?? null,
      setHost: async (p) => { if (p) await st.put('host', p); else await st.delete('host'); },
      getMember: async (p) => (await st.get('m:' + p)) ?? null,
      setMember: async (p, m) => { if (m) await st.put('m:' + p, m); else await st.delete('m:' + p); },
      listMembers: async () => [...(await st.list({ prefix: 'm:' }))].map(([k, v]) => [k.slice(2), v]),
    };
    // Maintien de la connexion : réponse par la plateforme, sans réveiller le salon.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return Response.json(await core.info(this.ad));
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket attendu', { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    const a = await core.admit(this.ad, Object.fromEntries(url.searchParams));
    if (!a.ok) {
      // Un refus HTTP serait illisible pour la page : on accepte puis on ferme avec un code explicite.
      server.accept();
      server.close(4000 + a.status, a.msg);
      return new Response(null, { status: 101, webSocket: client });
    }
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(a.att);
    await core.joined(this.ad, server, a);
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, message) { await core.onMessage(this.ad, ws, message); }
  async webSocketClose(ws, code, reason, wasClean) {
    console.log(JSON.stringify({ ev: 'ws-close', code, reason, wasClean }));
    await core.onClose(this.ad, ws, code);
    try { ws.close(code >= 3000 || code === 1000 ? code : undefined, reason); } catch { /* déjà fermée */ }
  }
  async webSocketError(ws, error) {
    console.log(JSON.stringify({ ev: 'ws-error', error: String(error) }));
    await core.onClose(this.ad, ws, 1006);
  }
}
