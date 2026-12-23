// Real Socket.IO clients against a real server.
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { io } from 'socket.io-client';
import { createGameServer } from '../server/app.js';
import { CFG } from '../shared/game.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, what = 'condition') {
  const end = Date.now() + ms;
  while (!fn()) { if (Date.now() > end) throw new Error(`timeout: ${what}`); await sleep(20); }
}

async function setup(t, opts = {}) {
  const server = createGameServer({ dbPath: ':memory:', ...opts });
  const port = await server.listen(0, '127.0.0.1');
  const clients = [];
  t.after(async () => { clients.forEach((c) => c.s.close()); await server.close(); });
  const client = async (p = port) => {
    const s = io(`http://127.0.0.1:${p}`, { transports: ['websocket'], forceNew: true, reconnection: false });
    const c = { s, state: null, room: null, results: null, events: [] };
    s.on('state', (v) => { c.state = v; }); s.on('room', (v) => { c.room = v; });
    s.on('results', (v) => { c.results = v; }); s.on('events', (v) => c.events.push(...v));
    c.req = (ev, data = {}) => s.timeout(4000).emitWithAck(ev, data);
    await new Promise((res) => s.on('connect', res));
    clients.push(c);
    return c;
  };
  return { server, port, client };
}
async function makeRoom(client, n) {
  const host = await client();
  const made = await host.req('create', { name: 'Host' });
  const all = [Object.assign(host, { seat: made })];
  for (let i = 1; i < n; i++) {
    const c = await client();
    c.seat = await c.req('join', { code: made.room.code, name: `P${i}` });
    assert.ok(c.seat.ok, c.seat.error);
    all.push(c);
  }
  return { code: made.room.code, all };
}

test('create and join by 6-character code; bad and full rooms rejected', async (t) => {
  const { client } = await setup(t);
  const { code, all } = await makeRoom(client, 2);
  assert.match(code, /^[A-Z0-9]{6}$/);
  const c = await client();
  assert.ok((await c.req('join', { code: 'ZZZZZZ' })).error);
  await all[0].req('settings', { maxPlayers: 2 });
  assert.match((await c.req('join', { code })).error, /full/);
  assert.ok((await all[1].req('settings', { map: 'school' })).error, 'non-host');
  assert.ok((await all[1].req('start')).error, 'non-host');
});

test('12 players share one state; a 13th is refused', async (t) => {
  const { client } = await setup(t);
  const { code, all } = await makeRoom(client, 12);
  const extra = await client();
  assert.ok((await extra.req('join', { code })).error);
  await all[0].req('start');
  await until(() => all.every((c) => c.state?.phase === 'playing'), 8000, 'playing');
  await sleep(200);
  assert.equal(all[0].state.players.length, 12);
  assert.equal(new Set(all.map((c) => c.state.holder)).size, 1);
});

test('movement is server-side; flooding, replays and forged events do not cheat', async (t) => {
  const { client, server } = await setup(t);
  const { code, all } = await makeRoom(client, 2);
  await all[0].req('start');
  await until(() => all[0].state?.phase === 'playing', 8000, 'playing');
  const game = server.rooms.get(code).game;
  const p = game.players.get(all[0].seat.id);
  Object.assign(p, { x: -18, z: 8 }); Object.assign(game.players.get(all[1].seat.id), { x: 18, z: 20 });
  for (let i = 1; i <= 500; i++) all[0].s.emit('input', { seq: i, x: 50, z: 0, sprint: true, pos: { x: 0, z: 0 } });
  all[0].s.emit('transfer', { to: all[1].seat.id }); all[0].s.emit('hit', { target: all[1].seat.id });
  await sleep(1000);
  const moved = p.x - -18;
  assert.ok(moved > 0 && moved <= CFG.sprint * CFG.holderBoost * 1.3, `moved ${moved} m in 1 s`);
  const x = p.x;
  all[0].s.emit('input', { seq: 1, x: 1, z: 0 }); // replayed sequence number
  await sleep(300);
  assert.equal(p.x, x);
});

test('bottle transfer is announced once to everyone', async (t) => {
  const { client, server } = await setup(t);
  const { code, all } = await makeRoom(client, 3);
  await all[0].req('start');
  await until(() => all[0].state?.phase === 'playing', 8000, 'playing');
  const game = server.rooms.get(code).game;
  const h = game.players.get(game.holder);
  const [a, b] = [...game.players.values()].filter((p) => p !== h);
  Object.assign(h, { x: 3, z: 10, dir: Math.PI / 2, stun: 0 }); Object.assign(a, { x: 4.2, z: 10 }); Object.assign(b, { x: -18, z: 8 });
  game.cooldown = 0;
  await sleep(500);
  for (const c of all) {
    const hits = c.events.filter((e) => e.from);
    assert.equal(hits.length, 1); assert.equal(hits[0].to, a.id); assert.equal(c.state.holder, a.id);
  }
});

test('holder disconnects, a new one is chosen, and the player can reconnect', async (t) => {
  const { client, server } = await setup(t);
  const { code, all } = await makeRoom(client, 3);
  await all[0].req('start');
  await until(() => all.every((c) => c.state?.holder), 8000, 'holder');
  const gone = all.find((c) => c.seat.id === all[0].state.holder);
  const other = all.find((c) => c !== gone);
  gone.s.close();
  await until(() => other.state.holder && other.state.holder !== gone.seat.id, 3000, 'new holder');
  assert.equal(other.state.players.find((p) => p.id === gone.seat.id).active, false);
  const back = await client();
  assert.ok((await back.req('rejoin', { code, id: gone.seat.id, key: 'wrong' })).error);
  assert.ok((await back.req('rejoin', { code, id: gone.seat.id, key: gone.seat.key })).ok);
  await until(() => back.state?.players.find((p) => p.id === gone.seat.id)?.active, 3000, 'active again');
  assert.equal(server.rooms.get(code).members.size, 3);
});

test('an expired seat is freed and empty rooms are deleted', async (t) => {
  const { client, server } = await setup(t, { graceMs: 150 });
  const { all } = await makeRoom(client, 2);
  all[1].s.close();
  await until(() => all[0].room?.members.length === 1, 3000, 'seat freed');
  all[0].s.close();
  await until(() => server.rooms.size === 0, 3000, 'room deleted');
});

test('timer ends, results and statistics are delivered, then replay works', async (t) => {
  const { client } = await setup(t, { duration: 2 });
  const { all } = await makeRoom(client, 2);
  await all[0].req('start');
  await until(() => all.every((c) => c.results), 10000, 'results');
  const r = all[0].results;
  assert.deepEqual(r, all[1].results);
  assert.notEqual(r.winner, r.loser);
  const loserClient = all.find((c) => c.seat.id === r.loser);
  const { stats } = await loserClient.req('stats', { account: loserClient.seat.account });
  assert.equal(stats.games, 1); assert.equal(stats.survived, 0);
  all[0].results = null;
  assert.ok((await all[0].req('start')).ok);
  await until(() => all[0].results, 10000, 'second round');
});

test('several rooms run at the same time without mixing', async (t) => {
  const { client, server } = await setup(t);
  const rooms = [];
  for (let i = 0; i < 4; i++) rooms.push(await makeRoom(client, 3));
  for (const r of rooms) await r.all[0].req('start');
  await until(() => rooms.every((r) => r.all.every((c) => c.state?.phase === 'playing')), 10000, 'all playing');
  assert.equal(server.rooms.size, 4);
  for (const r of rooms) {
    const ids = r.all.map((c) => c.seat.id).sort();
    assert.deepEqual(r.all[0].state.players.map((p) => p.id).sort(), ids);
  }
});

test('quick match pairs strangers and auto-starts', async (t) => {
  const { client } = await setup(t, { autoStartMs: 200 });
  const a = await client(), b = await client();
  const ra = await a.req('quick', { name: 'A' }), rb = await b.req('quick', { name: 'B' });
  assert.equal(ra.room.code, rb.room.code);
  await until(() => a.state && b.state, 5000, 'auto start');
});

test('requests are rate limited and junk payloads are survived', async (t) => {
  const { client } = await setup(t);
  const c = await client();
  const replies = await Promise.all(Array.from({ length: 60 }, () => c.req('join', { code: 'AAAAAA' })));
  assert.ok(replies.some((r) => /Too many/.test(r.error)));
  const d = await client();
  d.s.emit('input', null); d.s.emit('settings', 'x'); d.s.emit('rejoin', null); d.s.emit('join', { code: { toString: 1 } });
  assert.ok((await d.req('create', { name: '<b>x</b>\u0000', settings: { speed: '__proto__', maxPlayers: 99 } })).ok);
});

test('playable with 150 ms added latency each way', async (t) => {
  const { client, port, server } = await setup(t);
  const sockets = [];
  const proxy = net.createServer((a) => {
    const b = net.connect(port, '127.0.0.1');
    for (const [from, to] of [[a, b], [b, a]]) {
      sockets.push(from);
      from.on('data', (d) => setTimeout(() => !to.destroyed && to.write(d), 150));
      from.on('error', () => {}); from.on('close', () => setTimeout(() => to.destroy(), 200));
    }
  });
  await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
  t.after(() => { sockets.forEach((s) => s.destroy()); proxy.close(); });
  const host = await client();
  const made = await host.req('create', { name: 'near' });
  const far = await client(proxy.address().port);
  const t0 = Date.now();
  const seat = await far.req('join', { code: made.room.code, name: 'far' });
  assert.ok(Date.now() - t0 >= 290);
  await host.req('start');
  await until(() => far.state?.phase === 'playing', 9000, 'far playing');
  let seq = 0;
  const timer = setInterval(() => far.s.emit('input', { seq: ++seq, x: 0, z: -1 }), 1000 / 30);
  const p = server.rooms.get(made.room.code).game.players.get(seat.id);
  Object.assign(p, { x: -18, z: 10 });
  await sleep(1500); clearInterval(timer);
  assert.ok(p.z < 8, `z=${p.z}`);
  await until(() => far.state.ack === seq, 3000, 'all inputs acknowledged');
});
