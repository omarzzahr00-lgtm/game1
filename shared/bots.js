// Practice-mode AI: flee the holder, or chase the nearest player, pathfinding on a 1 m grid.
import { CFG } from './game.js';

export class Bot {
  constructor(id, map, rng = Math.random) {
    this.id = id; this.rng = rng; this.n = map.size; this.half = map.size / 2;
    this.free = [];
    for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) {
      const x = i - this.half + 0.5, z = j - this.half + 0.5, r = CFG.radius;
      this.free.push(!map.obstacles.some(([, ox, oz, w, d]) => Math.abs(x - ox) < w / 2 + r && Math.abs(z - oz) < d / 2 + r));
    }
    this.timer = 0; this.path = []; this.sprint = false;
  }

  cell(p) {
    const c = (v) => Math.max(0, Math.min(this.n - 1, Math.floor(v + this.half)));
    return c(p.z) * this.n + c(p.x);
  }
  point(k) { return { x: (k % this.n) - this.half + 0.5, z: Math.floor(k / this.n) - this.half + 0.5 }; }

  /** Breadth-first search from a cell: distances and parents. */
  search(start) {
    const n = this.n, dist = new Array(n * n).fill(-1), prev = new Array(n * n).fill(-1), q = [start];
    dist[start] = 0;
    for (let h = 0; h < q.length; h++) {
      const k = q[h], i = k % n;
      for (const m of [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k - n, k + n]) {
        if (m < 0 || m >= n * n || dist[m] >= 0 || !this.free[m]) continue;
        dist[m] = dist[k] + 1; prev[m] = k; q.push(m);
      }
    }
    return { dist, prev };
  }

  plan(game, me) {
    const others = [...game.players.values()].filter((p) => p !== me && p.active);
    const mine = this.search(this.cell(me));
    let goal = -1;
    if (game.holder === me.id) {
      let best = 1e9;
      for (const o of others.filter((p) => game.canTarget(p))) {
        const d = mine.dist[this.cell(o)];
        if (d >= 0 && d < best) { best = d; goal = this.cell(o); }
      }
      this.sprint = best < 9;
    } else {
      const h = game.players.get(game.holder);
      if (!h) return;
      const theirs = this.search(this.cell(h));
      let best = -1e9;
      for (let t = 0; t < 40; t++) {
        const k = Math.floor(this.rng() * this.n * this.n);
        if (mine.dist[k] < 0 || theirs.dist[k] < 0) continue;
        const score = theirs.dist[k] - 0.6 * mine.dist[k];
        if (score > best) { best = score; goal = k; }
      }
      this.sprint = Math.hypot(h.x - me.x, h.z - me.z) < 7;
    }
    this.path = [];
    for (let k = goal; k >= 0 && mine.prev[k] >= 0; k = mine.prev[k]) this.path.unshift(this.point(k));
  }

  input(game, dt) {
    const me = game.players.get(this.id);
    if (!me) return { x: 0, z: 0, sprint: false };
    this.timer -= dt;
    if (this.timer <= 0) { this.plan(game, me); this.timer = 0.25 + this.rng() * 0.2; }
    while (this.path.length && Math.hypot(this.path[0].x - me.x, this.path[0].z - me.z) < 0.6) this.path.shift();
    let next = this.path[0];
    const target = game.holder === me.id
      ? [...game.players.values()].filter((p) => game.canTarget(p) && Math.hypot(p.x - me.x, p.z - me.z) < 3 && !game.blocked(me, p))[0]
      : null;
    if (target) next = target;
    if (!next) return { x: 0, z: 0, sprint: false };
    const dx = next.x - me.x, dz = next.z - me.z, d = Math.hypot(dx, dz) || 1;
    // slightly slower than full stick so that people can beat them
    return { x: (dx / d) * 0.92, z: (dz / d) * 0.92, sprint: this.sprint && me.stamina > 0.15 };
  }
}
