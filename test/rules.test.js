import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, DT, CFG, collide, sanitizeInput } from '../shared/game.js';
import { Bot } from '../shared/bots.js';
import { MAPS, MAP_IDS } from '../shared/maps.js';

function playing(n = 2, opts = {}) {
  const g = new Game({ duration: 60, ...opts });
  for (let i = 0; i < n; i++) g.addPlayer(`p${i}`, `P${i}`);
  for (let i = 0; i < CFG.tick * CFG.countdown + 2; i++) g.step();
  g.takeEvents();
  return g;
}
function place(g, holderAt, otherAt) {
  g.holder = 'p0'; g.cooldown = 0;
  Object.assign(g.players.get('p0'), holderAt, { stun: 0, dir: Math.PI / 2 });
  Object.assign(g.players.get('p1'), otherAt, { stun: 0 });
}

test('hit only inside range, facing the target and not through obstacles', () => {
  const g = playing();
  place(g, { x: 3, z: 10 }, { x: 3 + CFG.hitRange + 0.1, z: 10 }); g.tryHit(); assert.equal(g.holder, 'p0');
  place(g, { x: 3, z: 10 }, { x: 1.8, z: 10 }); g.tryHit(); assert.equal(g.holder, 'p0', 'behind the holder');
  g.map = { size: 44, obstacles: [['stall', 3.6, 10, 0.2, 2]] };
  place(g, { x: 3, z: 10 }, { x: 4.3, z: 10 }); g.tryHit(); assert.equal(g.holder, 'p0', 'through a wall');
  g.map = MAPS.medina;
  place(g, { x: 3, z: 10 }, { x: 4.3, z: 10 }); g.tryHit(); assert.equal(g.holder, 'p1');
  assert.equal(g.players.get('p0').hits, 1);
});

test('cooldown blocks an immediate hit back', () => {
  const g = playing();
  place(g, { x: 3, z: 10 }, { x: 4, z: 10 }); g.tryHit();
  for (let i = 0; i < CFG.tick * 1.5; i++) g.step();
  assert.equal(g.holder, 'p1');
  assert.equal(g.takeEvents().filter((e) => e.from).length, 1);
});

test('only the holder can transfer', () => {
  const g = playing(3);
  g.holder = 'p2'; Object.assign(g.players.get('p2'), { x: -18, z: 8 });
  Object.assign(g.players.get('p0'), { x: 3, z: 10 }); Object.assign(g.players.get('p1'), { x: 4, z: 10 });
  g.cooldown = 0; g.tryHit();
  assert.equal(g.holder, 'p2');
});

test('timer expiry and winner calculation', () => {
  const g = playing(3, { duration: 1 });
  for (let i = 0; i < 40; i++) g.step();
  assert.equal(g.phase, 'ended'); assert.equal(g.timeLeft, 0);
  const r = g.results();
  assert.equal(r.loser, g.holder);
  assert.notEqual(r.winner, g.holder);
  assert.equal(r.ranking.at(-1).id, g.holder);
  assert.equal(r.ranking.filter((p) => p.survived).length, 2);
});

test('input is sanitised', () => {
  assert.deepEqual(sanitizeInput({ x: 'a', z: Infinity, sprint: 1 }), { x: 0, z: 0, sprint: false });
  const big = sanitizeInput({ x: 100, z: 100 });
  assert.ok(Math.hypot(big.x, big.z) <= 1.000001);
  assert.deepEqual(sanitizeInput(null), { x: 0, z: 0, sprint: false });
});

test('stamina runs out while sprinting', () => {
  const g = playing();
  const p = g.players.get('p0');
  for (let i = 0; i < CFG.tick * 3; i++) { p.input = { x: 1, z: 0, sprint: true }; g.step(); }
  assert.ok(p.stamina < 0.2);
});

test('walls hold and every map is fully reachable', () => {
  for (const id of MAP_IDS) {
    const map = MAPS[id], p = { x: 999, z: -999 };
    collide(p, map);
    assert.ok(Math.abs(p.x) <= map.size / 2 && Math.abs(p.z) <= map.size / 2);
    const bot = new Bot('b', map);
    const { dist } = bot.search(bot.free.indexOf(true));
    const cut = bot.free.filter((f, k) => f && dist[k] < 0).length;
    assert.equal(cut, 0, `${id} has ${cut} unreachable cells`);
  }
});

test('bots actually catch each other on every map', () => {
  for (const map of MAP_IDS) {
    const g = new Game({ map, duration: 90 });
    const bots = [];
    for (let i = 0; i < 6; i++) { g.addPlayer(`b${i}`, `B${i}`); bots.push(new Bot(`b${i}`, g.map)); }
    let transfers = 0;
    while (g.phase !== 'ended') {
      for (const b of bots) g.players.get(b.id).input = b.input(g, DT);
      g.step();
      transfers += g.takeEvents().filter((e) => e.from).length;
    }
    console.log(map, 'bot transfers in 90 s:', transfers);
    assert.ok(transfers >= 3, `${map}: ${transfers}`);
  }
});

test('no tag-back with three or more players', () => {
  const g = playing(3);
  Object.assign(g.players.get('p2'), { x: -18, z: 8 });
  place(g, { x: 3, z: 10 }, { x: 4, z: 10 }); g.tryHit();
  assert.equal(g.holder, 'p1');
  g.cooldown = 0; Object.assign(g.players.get('p1'), { stun: 0, dir: -Math.PI / 2 });
  g.tryHit(); assert.equal(g.holder, 'p1');
  g.immuneTime = 0; g.tryHit(); assert.equal(g.holder, 'p0');
});

test('a round with one player left has no loser', () => {
  const g = playing();
  g.removePlayer('p1');
  assert.deepEqual([g.results().cancelled, g.results().loser, g.results().winner], [true, null, null]);
});
