// Connexion au salon : ouverture, maintien, reconnexion automatique.
const RETRY = [500, 1000, 2000, 3000, 5000, 5000, 8000];
const REASON = { 4403: 'Ce salon est complet.', 4003: 'L’hôte vous a retiré du salon.', 4008: 'Connexion fermée : trop de messages.', 4001: 'Ce salon est ouvert dans un autre onglet.' };
export class RoomLink {
  constructor(on) { this.on = on; this.pid = this.tok = this.host = null; this.players = []; this.ws = null; this.tries = 0; this.dead = true; this.code = null; }
  get isHost() { return this.pid && this.pid === this.host; }
  get other() { return this.players.find((p) => p.pid !== this.pid) || null; }
  open(code, name, resume) {
    this.code = code; this.name = name; this.dead = false; this.tries = 0;
    if (resume) { this.pid = resume.pid; this.tok = resume.tok; }
    this.#connect();
  }
  #connect() {
    const q = new URLSearchParams({ name: this.name });
    if (this.tok) { q.set('pid', this.pid); q.set('tok', this.tok); }
    const ws = (this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/${this.code}?${q}`));
    this.last = performance.now();
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      this.last = performance.now();
      if (e.data === 'pong') return;
      let m; try { m = JSON.parse(e.data); } catch { return; }
      this.#recv(m);
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      clearInterval(this.beat);
      if (this.dead) return;
      if (REASON[e.code] || this.tries >= 24) { this.dead = true; return this.on.lost(REASON[e.code] || 'Connexion au salon perdue.'); }
      this.on.down();
      setTimeout(() => { if (!this.dead) this.#connect(); }, RETRY[Math.min(this.tries++, RETRY.length - 1)]);
    };
    clearInterval(this.beat);
    this.beat = setInterval(() => {
      if (ws.readyState === 1) ws.send('ping');
      if (performance.now() - this.last > (document.hidden ? 150e3 : 45e3)) ws.close(4000, 'muette');
    }, 15e3);
  }
  #recv(m) {
    if (m.t === 'welcome') { this.pid = m.you; this.tok = m.tok; this.host = m.host; this.players = m.players; this.tries = 0; this.on.welcome(m.back); }
    else if (m.t === 'join') { this.players = this.players.filter((p) => p.pid !== m.pid).concat({ pid: m.pid, name: m.name }); this.on.join(m); }
    else if (m.t === 'leave') { const p = this.players.find((x) => x.pid === m.pid); this.players = this.players.filter((x) => x.pid !== m.pid); this.on.leave({ ...m, name: p?.name }); }
    else if (m.t === 'name') { const p = this.players.find((x) => x.pid === m.pid); if (p) p.name = m.name; this.on.name(m); }
    else if (m.t === 'host') { this.host = m.pid; this.on.host(); }
    else if (m.t === 'msg' && m.from !== this.pid && m.d && typeof m.d === 'object') this.on.msg(m.d);
  }
  raw(o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  send(d) { this.raw({ d }); }
  /** Faux si l'envoi s'accumule : on saute alors un instantané, le suivant contiendra tout. */
  get ready() { return this.ws?.readyState === 1 && this.ws.bufferedAmount < 200e3; }
  rename(n) { this.name = n; this.raw({ name: n }); }
  close() { this.dead = true; clearInterval(this.beat); this.ws?.close(1000, 'départ'); this.ws = null; this.pid = this.tok = this.host = null; this.players = []; }
}
