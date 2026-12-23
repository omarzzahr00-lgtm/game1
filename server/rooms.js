import { randomInt, randomBytes } from 'node:crypto';
import { Game, sanitizeInput, DT, CFG } from '../shared/game.js';
import { MAP_IDS } from '../shared/maps.js';
import { SPEEDS } from '../shared/game.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const DURATIONS = [60, 120, 180, 300];
const STILL = { x: 0, z: 0, sprint: false };

export function cleanSettings(raw, current) {
  const s = { ...current };
  if (DURATIONS.includes(raw?.duration)) s.duration = raw.duration;
  if (Number.isInteger(raw?.maxPlayers) && raw.maxPlayers >= 2 && raw.maxPlayers <= 12) s.maxPlayers = raw.maxPlayers;
  if (MAP_IDS.includes(raw?.map)) s.map = raw.map;
  if (typeof raw?.speed === 'string' && Object.hasOwn(SPEEDS, raw.speed)) s.speed = raw.speed;
  if (typeof raw?.isPublic === 'boolean') s.isPublic = raw.isPublic;
  return s;
}

export class Room {
  constructor(io, code, settings, db, opts, onEmpty) {
    Object.assign(this, { io, code, settings, db, opts, onEmpty });
    this.members = new Map(); this.host = null; this.game = null; this.timer = null;
    this.autoStart = null; this.autoStartAt = null; this.lastResults = null;
  }

  get channel() { return `room:${this.code}`; }
  get connected() { return [...this.members.values()].filter((m) => m.socket); }
  get full() { return this.members.size >= this.settings.maxPlayers; }

  add(socket, name, account) {
    const id = randomBytes(6).toString('hex');
    const member = { id, name, account, key: randomBytes(16).toString('hex'), socket: null, queue: [], seq: 0, ack: 0, credit: 0, drop: null };
    this.members.set(id, member);
    this.host ??= id;
    this.attach(member, socket);
    if (this.game && this.game.phase !== 'ended') this.game.addPlayer(id, name);
    this.changed();
    return member;
  }

  attach(member, socket) {
    clearTimeout(member.drop);
    member.socket = socket;
    member.queue = []; member.seq = 0; member.ack = 0;
    socket.data.room = this; socket.data.member = member;
    socket.join(this.channel);
  }

  reconnect(member, socket) {
    const old = member.socket;
    if (old && old !== socket) { old.data.room = old.data.member = null; old.leave(this.channel); old.disconnect(true); }
    this.attach(member, socket);
    this.game?.setActive(member.id, true);
    this.changed();
  }

  disconnect(member) {
    member.socket = null; member.queue = [];
    this.game?.setActive(member.id, false);
    member.drop = setTimeout(() => this.remove(member), this.opts.graceMs);
    this.changed();
  }

  remove(member) {
    clearTimeout(member.drop);
    if (!this.members.delete(member.id)) return;
    member.socket?.leave(this.channel);
    if (member.socket) member.socket.data.room = member.socket.data.member = null;
    this.game?.removePlayer(member.id);
    if (!this.members.size) return this.destroy();
    this.changed();
  }

  destroy() {
    clearInterval(this.timer); clearTimeout(this.autoStart);
    for (const m of this.members.values()) clearTimeout(m.drop);
    this.onEmpty(this);
  }

  /** Re-elect the host, manage public auto-start, then tell everyone. */
  changed() {
    if (!this.members.get(this.host)?.socket) this.host = this.connected[0]?.id ?? this.members.keys().next().value;
    const waiting = this.settings.isPublic && !this.running && this.connected.length >= 2;
    if (waiting && !this.autoStart) {
      const ms = this.lastResults ? this.opts.rematchMs : this.opts.autoStartMs;
      this.autoStartAt = Date.now() + ms;
      this.autoStart = setTimeout(() => { this.autoStart = null; this.start(); }, ms);
    } else if (!waiting && this.autoStart) {
      clearTimeout(this.autoStart); this.autoStart = this.autoStartAt = null;
    }
    this.io.to(this.channel).emit('room', this.info());
  }

  get running() { return Boolean(this.game && this.game.phase !== 'ended'); }

  info() {
    return {
      code: this.code, host: this.host, settings: this.settings, running: this.running,
      startsIn: this.autoStartAt ? Math.max(0, this.autoStartAt - Date.now()) : null,
      members: [...this.members.values()].map((m) => ({ id: m.id, name: m.name, connected: Boolean(m.socket) })),
    };
  }

  start() {
    if (this.running || this.connected.length < 2) return false;
    clearTimeout(this.autoStart); this.autoStart = this.autoStartAt = null;
    this.lastResults = null;
    const { map, duration, speed } = this.settings;
    this.game = new Game({ map, speed, duration: this.opts.duration ?? duration });
    for (const m of this.members.values()) {
      this.game.addPlayer(m.id, m.name);
      if (!m.socket) this.game.setActive(m.id, false);
      m.queue = [];
    }
    this.accounts = new Map();
    let ticks = 0, last = performance.now(), acc = 0;
    this.changed();
    this.timer = setInterval(() => {
      const now = performance.now();
      acc = Math.min(acc + (now - last) / 1000, 0.5); last = now;
      while (acc >= DT && this.game.phase !== 'ended') {
        acc -= DT; this.tick();
        if (++ticks % 2 === 0) this.broadcast();
      }
      if (this.game.phase === 'ended') this.finish();
    }, 1000 / CFG.tick);
  }

  tick() {
    for (const m of this.members.values()) this.accounts.set(m.id, m.account);
    this.game.step(DT, (p) => {
      const m = this.members.get(p.id);
      if (!m) return [];
      // Each tick earns one input. This caps speed no matter how fast a client sends.
      m.credit = Math.min(m.credit + 1, 6);
      const n = Math.min(m.queue.length, m.credit, 2 + (m.queue.length > 4));
      m.credit -= n;
      const used = m.queue.splice(0, n);
      if (used.length) { m.ack = used.at(-1).seq; m.idle = 0; return used.map((u) => u.input); }
      // silent client: still let stun and stamina recover
      return (m.idle = (m.idle ?? 0) + 1) > 6 ? [STILL] : [];
    });
    const events = this.game.takeEvents();
    if (events.length) this.io.to(this.channel).emit('events', events);
    const alive = [...this.game.players.values()].filter((p) => p.active).length;
    if (alive < 2 && this.members.size < 2) this.game.phase = 'ended';
  }

  broadcast() {
    const snap = this.game.snapshot();
    for (const m of this.members.values()) m.socket?.volatile.emit('state', { ...snap, ack: m.ack });
  }

  finish() {
    clearInterval(this.timer);
    const results = this.game.results();
    this.broadcast();
    const played = this.game.duration - this.game.timeLeft;
    if (!results.cancelled && played >= Math.min(30, this.game.duration)) {
      for (const r of results.ranking) {
        const token = this.accounts.get(r.id);
        if (token) this.db.record(token, r);
      }
    }
    this.lastResults = results;
    this.io.to(this.channel).emit('results', results);
    this.changed();
  }

  input(member, raw) {
    if (!this.running || !Number.isSafeInteger(raw?.seq) || raw.seq <= member.seq) return; // drops duplicates and replays
    member.seq = raw.seq;
    member.queue.push({ seq: raw.seq, input: sanitizeInput(raw) });
    if (member.queue.length > 15) member.queue.shift();
  }
}

export function makeCode(taken) {
  let code;
  do code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  while (taken.has(code));
  return code;
}
