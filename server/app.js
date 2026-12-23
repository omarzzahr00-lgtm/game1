import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'node:url';
import { Room, cleanSettings, makeCode } from './rooms.js';
import { openDb } from './db.js';

const root = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const DEFAULTS = { duration: 180, maxPlayers: 12, map: 'medina', speed: 'normal', isPublic: false };

const cleanName = (n) => (typeof n === 'string' ? n.replace(/[\p{C}<>]/gu, '').trim().slice(0, 14) : '') || 'Player';

/** Token bucket: `rate` per second with a `burst` allowance. */
function bucket(rate, burst) {
  let tokens = burst, last = Date.now();
  return () => {
    const now = Date.now();
    tokens = Math.min(burst, tokens + ((now - last) / 1000) * rate); last = now;
    return tokens >= 1 ? (tokens--, true) : false;
  };
}

export function createGameServer(options = {}) {
  const opts = {
    dbPath: root('data/qer3a.sqlite'), graceMs: 30000, autoStartMs: 10000, rematchMs: 15000,
    duration: null, maxRooms: 500, origin: undefined, ...options,
  };
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); });
  app.use(express.static(root('public')));
  app.use('/shared', express.static(root('shared')));
  app.use('/vendor/three', express.static(root('node_modules/three/build')));
  const rooms = new Map();
  app.get('/health', (_req, res) => res.json({ ok: true, rooms: rooms.size }));

  const http = createServer(app);
  const io = new Server(http, { maxHttpBufferSize: 4096, ...(opts.origin ? { cors: { origin: opts.origin } } : {}) });
  const db = openDb(opts.dbPath);

  const create = (settings) => {
    const code = makeCode(rooms);
    const room = new Room(io, code, settings, db, opts, (r) => rooms.delete(r.code));
    rooms.set(code, room);
    return room;
  };

  io.on('connection', (socket) => {
    const general = bucket(8, 20), inputs = bucket(45, 90);
    const leave = () => socket.data.room?.remove(socket.data.member);
    const on = (event, handler) => socket.on(event, (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      if (!general()) return reply({ error: 'Too many requests, slow down.' });
      try { reply(handler(payload ?? {}) ?? { ok: true }); }
      catch (err) { console.error(event, err); reply({ error: 'Server error' }); }
    });

    const enter = (room, payload) => {
      leave();
      const name = cleanName(payload.name);
      const account = db.login(payload.account, name);
      const member = room.add(socket, name, account.token);
      return { ok: true, id: member.id, key: member.key, account: account.token, stats: account.stats, room: room.info() };
    };

    on('create', (p) => {
      if (rooms.size >= opts.maxRooms) return { error: 'Server is full, try again later.' };
      return enter(create(cleanSettings(p.settings, DEFAULTS)), p);
    });
    on('join', (p) => {
      const code = typeof p.code === 'string' ? p.code.trim().toUpperCase() : '';
      const room = rooms.get(code);
      if (!room) return { error: 'No room with that code.' };
      if (room === socket.data.room) return { error: 'You are already in this room.' };
      if (room.full) return { error: 'That room is full.' };
      return enter(room, p);
    });
    on('quick', (p) => {
      let room = [...rooms.values()]
        .filter((r) => r.settings.isPublic && !r.full && r !== socket.data.room && r.connected.length)
        .sort((a, b) => a.running - b.running || b.members.size - a.members.size)[0];
      if (!room) {
        if (rooms.size >= opts.maxRooms) return { error: 'Server is full, try again later.' };
        room = create({ ...DEFAULTS, isPublic: true });
      }
      return enter(room, p);
    });
    on('rejoin', (p) => {
      const room = rooms.get(p.code);
      const member = room?.members.get(p.id);
      if (!member || member.key !== p.key) return { error: 'Your seat has expired.' };
      if (socket.data.room && socket.data.member !== member) leave();
      room.reconnect(member, socket);
      return { ok: true, id: member.id, room: room.info(), results: room.running ? null : room.lastResults };
    });
    on('settings', (p) => {
      const { room, member } = socket.data;
      if (!room || room.host !== member.id) return { error: 'Only the host can change settings.' };
      if (room.running) return { error: 'The round has already started.' };
      const next = cleanSettings(p, room.settings);
      if (next.maxPlayers < room.members.size) return { error: 'More players are already in the room.' };
      room.settings = next; room.changed();
    });
    on('start', () => {
      const { room, member } = socket.data;
      if (!room || room.host !== member.id) return { error: 'Only the host can start.' };
      if (room.connected.length < 2) return { error: 'You need at least 2 players.' };
      if (room.running) return { error: 'The round has already started.' };
      room.start();
    });
    on('leave', () => { leave(); });
    on('stats', (p) => ({ ok: true, stats: typeof p.account === 'string' ? db.stats(p.account) : null }));
    socket.on('ping?', (ack) => typeof ack === 'function' && general() && ack());
    socket.on('input', (payload) => {
      const { room, member } = socket.data;
      if (room && inputs()) room.input(member, payload);
    });
    socket.on('disconnect', () => { const { room, member } = socket.data; if (room) room.disconnect(member); });
  });

  return {
    http, io, rooms, db,
    listen: (port = 0, host) => new Promise((res) => http.listen(port, host, () => res(http.address().port))),
    async close() {
      for (const r of [...rooms.values()]) r.destroy();
      await new Promise((res) => io.close(res));
      for (const r of [...rooms.values()]) r.destroy();
      db.close();
    },
  };
}
