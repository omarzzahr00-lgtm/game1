// Authoritative rules. Runs on the server for online play and in the browser for Practice.
import { MAPS } from './maps.js';

export const CFG = {
  tick: 30, radius: 0.45, walk: 3.4, run: 5.0, sprint: 7.2, holderBoost: 1.07,
  staminaDrain: 0.38, staminaRegen: 0.2, hitRange: 1.5, hitArcCos: 0.2,
  cooldown: 2, tagBack: 5, stun: 0.7, countdown: 3,
};
export const SPEEDS = { slow: 0.85, normal: 1, fast: 1.2 };
export const DT = 1 / CFG.tick;

export function sanitizeInput(raw) {
  const num = (v) => (Number.isFinite(v) ? v : 0);
  let x = num(raw?.x), z = num(raw?.z);
  const len = Math.hypot(x, z);
  if (len > 1) { x /= len; z /= len; }
  return { x, z, sprint: raw?.sprint === true };
}

export function collide(p, map) {
  const r = CFG.radius, half = map.size / 2 - r;
  for (const [, ox, oz, w, d] of map.obstacles) {
    const hw = w / 2, hd = d / 2;
    const cx = Math.max(ox - hw, Math.min(p.x, ox + hw));
    const cz = Math.max(oz - hd, Math.min(p.z, oz + hd));
    const dx = p.x - cx, dz = p.z - cz, dist = Math.hypot(dx, dz);
    if (dist >= r) continue;
    if (dist > 1e-6) { p.x = cx + (dx / dist) * r; p.z = cz + (dz / dist) * r; }
    else if (hw - Math.abs(p.x - ox) < hd - Math.abs(p.z - oz)) p.x = ox + Math.sign(p.x - ox || 1) * (hw + r);
    else p.z = oz + Math.sign(p.z - oz || 1) * (hd + r);
  }
  p.x = Math.max(-half, Math.min(half, p.x));
  p.z = Math.max(-half, Math.min(half, p.z));
}

/** One fixed step of one player. Used by the simulation and by client-side prediction. */
export function movePlayer(p, input, map, speedMul, isHolder, dt = DT) {
  if (p.stun > 0) { p.stun = Math.max(0, p.stun - dt); p.speed = 0; return; }
  const mag = Math.hypot(input.x, input.z);
  const sprinting = input.sprint && mag > 0.1 && p.stamina > 0 && !p.tired;
  if (sprinting) p.stamina = Math.max(0, p.stamina - CFG.staminaDrain * dt);
  else p.stamina = Math.min(1, p.stamina + CFG.staminaRegen * dt);
  if (p.stamina === 0) p.tired = true;
  if (p.stamina > 0.25) p.tired = false;
  const top = sprinting ? CFG.sprint : mag < 0.55 ? CFG.walk : CFG.run;
  const speed = mag > 0.1 ? top * speedMul * (isHolder ? CFG.holderBoost : 1) : 0;
  p.speed = speed;
  if (!speed) return;
  const ux = input.x / mag, uz = input.z / mag;
  p.dir = Math.atan2(ux, uz);
  p.x += ux * speed * dt; p.z += uz * speed * dt;
  collide(p, map);
}

export class Game {
  constructor({ map = 'medina', duration = 180, speed = 'normal', rng = Math.random } = {}) {
    this.mapId = map; this.map = MAPS[map]; this.duration = duration;
    this.speedMul = SPEEDS[speed] ?? 1; this.rng = rng;
    this.players = new Map(); this.phase = 'countdown';
    this.countdown = CFG.countdown; this.timeLeft = duration;
    this.holder = null; this.cooldown = 0; this.immune = null; this.immuneTime = 0; this.events = [];
  }

  spawnPoint() {
    let best = { x: 0, z: 8 }, bestScore = -1;
    for (let i = 0; i < 40; i++) {
      const c = { x: (this.rng() - 0.5) * (this.map.size - 4), z: (this.rng() - 0.5) * (this.map.size - 4) };
      const probe = { ...c }; collide(probe, this.map);
      if (probe.x !== c.x || probe.z !== c.z) continue;
      let near = 99;
      for (const o of this.players.values()) near = Math.min(near, Math.hypot(o.x - c.x, o.z - c.z));
      if (near > bestScore) { best = c; bestScore = near; }
    }
    return best;
  }

  addPlayer(id, name) {
    const { x, z } = this.spawnPoint();
    this.players.set(id, {
      id, name, x, z, dir: 0, speed: 0, stamina: 1, tired: false, stun: 0, active: true,
      input: { x: 0, z: 0, sprint: false }, holds: 0, hits: 0, holdTime: 0,
    });
  }

  /** Inactive (disconnected) players cannot move, hit or be hit. */
  setActive(id, active) {
    const p = this.players.get(id);
    if (!p) return;
    p.active = active;
    p.input = { x: 0, z: 0, sprint: false };
    if (!active && this.holder === id) this.pickHolder();
    if (active && !this.players.get(this.holder)?.active) this.pickHolder();
  }

  removePlayer(id) {
    this.players.delete(id);
    if (this.holder === id) this.pickHolder();
  }

  pickHolder() {
    const pool = [...this.players.values()].filter((p) => p.active);
    if (!pool.length || this.phase === 'ended') { this.holder = null; return; }
    const p = pool[Math.floor(this.rng() * pool.length)];
    this.giveBottle(null, p);
  }

  giveBottle(from, to) {
    this.holder = to.id; to.holds++;
    this.cooldown = CFG.cooldown;
    this.immune = from?.id ?? null; this.immuneTime = CFG.tagBack;
    if (from) { from.hits++; to.stun = CFG.stun; }
    this.events.push({ type: 'transfer', from: from?.id ?? null, to: to.id });
  }

  /** No tag-backs: the previous holder is safe for a while, unless only two are playing. */
  canTarget(p) {
    if (!p.active || p.id === this.holder) return false;
    if (p.id !== this.immune || this.immuneTime <= 0) return true;
    return [...this.players.values()].filter((q) => q.active).length <= 2;
  }

  tryHit() {
    const h = this.players.get(this.holder);
    if (!h || !h.active || this.cooldown > 0 || h.stun > 0) return;
    let target = null, best = CFG.hitRange;
    for (const p of this.players.values()) {
      if (!this.canTarget(p)) continue;
      const dx = p.x - h.x, dz = p.z - h.z, d = Math.hypot(dx, dz);
      if (d > best) continue;
      // the holder must be facing the target (skipped when bodies already touch)
      if (d > CFG.radius * 2.2 && (dx * Math.sin(h.dir) + dz * Math.cos(h.dir)) / d < CFG.hitArcCos) continue;
      if (this.blocked(h, p)) continue;
      target = p; best = d;
    }
    if (target) this.giveBottle(h, target);
  }

  blocked(a, b) {
    for (let i = 1; i < 6; i++) {
      const x = a.x + ((b.x - a.x) * i) / 6, z = a.z + ((b.z - a.z) * i) / 6;
      if (this.map.obstacles.some(([, ox, oz, w, d]) => Math.abs(x - ox) < w / 2 && Math.abs(z - oz) < d / 2)) return true;
    }
    return false;
  }

  separate() {
    const list = [...this.players.values()].filter((p) => p.active);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      let dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      const min = CFG.radius * 2;
      if (d >= min) continue;
      if (d < 1e-6) { dx = 1; dz = 0; d = 1; }
      const push = (min - d) / 2;
      a.x -= (dx / d) * push; a.z -= (dz / d) * push;
      b.x += (dx / d) * push; b.z += (dz / d) * push;
      collide(a, this.map); collide(b, this.map);
    }
  }

  /** inputsFor(player) returns the inputs to consume this tick (one by default). */
  step(dt = DT, inputsFor = (p) => [p.input]) {
    if (this.phase === 'ended') return;
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      for (const p of this.players.values()) inputsFor(p); // discard early inputs, keep acks moving
      if (this.countdown <= 0) { this.phase = 'playing'; this.pickHolder(); }
      return;
    }
    for (const p of this.players.values()) {
      if (!p.active) continue;
      for (const input of inputsFor(p)) movePlayer(p, input, this.map, this.speedMul, this.holder === p.id, dt);
    }
    this.separate();
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.immuneTime = Math.max(0, this.immuneTime - dt);
    const h = this.players.get(this.holder);
    if (h) h.holdTime += dt;
    this.tryHit();
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 1e-9) { this.timeLeft = 0; this.phase = 'ended'; }
  }

  takeEvents() { const e = this.events; this.events = []; return e; }

  results() {
    const cancelled = this.players.size < 2;
    const loser = cancelled ? null : this.holder;
    const ranking = [...this.players.values()]
      .sort((a, b) => (a.id === loser) - (b.id === loser) || b.active - a.active || a.holdTime - b.holdTime || b.hits - a.hits)
      .map((p, i) => ({
        id: p.id, name: p.name, rank: i + 1, holds: p.holds, hits: p.hits,
        holdTime: Math.round(p.holdTime), survived: p.id !== loser && p.active,
      }));
    return { cancelled, loser, winner: cancelled ? null : ranking.find((r) => r.survived)?.id ?? null, ranking };
  }

  snapshot() {
    const r = (v) => Math.round(v * 1000) / 1000;
    return {
      phase: this.phase, countdown: r(this.countdown), timeLeft: r(this.timeLeft),
      holder: this.holder, cooldown: r(this.cooldown),
      players: [...this.players.values()].map((p) => ({
        id: p.id, x: r(p.x), z: r(p.z), dir: r(p.dir), speed: r(p.speed),
        stamina: r(p.stamina), tired: p.tired, stun: r(p.stun), active: p.active,
      })),
    };
  }
}
