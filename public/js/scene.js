// Low-poly 3D world built from primitives.
import * as THREE from 'three';

const materials = new Map();
const mat = (color, extra) => {
  const key = color + JSON.stringify(extra ?? {});
  if (!materials.has(key)) materials.set(key, new THREE.MeshLambertMaterial({ color, ...extra }));
  return materials.get(key);
};
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const CONE = new THREE.ConeGeometry(0.5, 1, 8);
const BALL = new THREE.IcosahedronGeometry(0.5, 1);
function mesh(parent, geo, color, w, h, d, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat(color));
  m.scale.set(w, h, d); m.position.set(x, y, z); parent.add(m);
  return m;
}
const box = (p, c, w, h, d, x, y, z) => mesh(p, BOX, c, w, h, d, x, y, z);

const WALLS = [0xc8694a, 0xe2a06b, 0xd98b7a, 0xf1d3a1];
const BUILD = {
  house(g, w, d, i) {
    const h = 3.2 + (i % 3) * 0.5;
    box(g, WALLS[i % 4], w, h, d, 0, h / 2);
    box(g, 0x8a3d28, w + 0.05, 0.25, d + 0.05, 0, h);
    for (let x = -w / 2 + 0.4; x < w / 2; x += 1.1) for (const z of [-d / 2 + 0.2, d / 2 - 0.2]) box(g, WALLS[i % 4], 0.5, 0.4, 0.35, x, h + 0.3, z);
    for (const s of [-1, 1]) {
      const z = (s * d) / 2;
      box(g, 0x1f6f8b, 1, 1.7, 0.1, 0, 0.85, z);
      mesh(g, CYL, 0x1f6f8b, 1, 0.1, 1, 0, 1.7, z).rotation.x = Math.PI / 2;
      for (const x of [-w / 3, w / 3]) box(g, 0x2a9d8f, 0.8, 0.9, 0.1, x, 2.2, z);
    }
  },
  villa(g, w, d, i) {
    box(g, 0xfaf7ef, w, 3, d, 0, 1.5); box(g, 0x2b7bbb, w + 0.1, 0.3, d + 0.1, 0, 3.1);
    box(g, 0xfaf7ef, w / 2, 1.6, d / 2, i % 2 ? w / 5 : -w / 5, 4);
    for (const s of [-1, 1]) {
      box(g, 0x2b7bbb, 1.1, 1.8, 0.1, 0, 0.9, (s * d) / 2);
      for (const x of [-w / 3, w / 3]) box(g, 0x2b7bbb, 1.2, 1, 0.1, x, 1.8, (s * d) / 2);
    }
  },
  shop(g, w, d, i) {
    box(g, 0xf4e1c1, w, 2.8, d, 0, 1.4);
    const color = [0x2a9d8f, 0xe76f51, 0x457b9d][i % 3];
    for (const s of [-1, 1]) {
      box(g, 0x5b3a29, w * 0.6, 1.6, 0.1, 0, 0.8, (s * d) / 2);
      box(g, color, w, 0.15, 0.7, 0, 2, s * (d / 2 + 0.25)).rotation.x = s * 0.35;
      box(g, 0x5b3a29, 0.1, 1.6, d * 0.6, (s * w) / 2, 0.8, 0);
    }
    box(g, color, w + 0.1, 0.4, d + 0.1, 0, 2.9);
  },
  school(g, w, d) {
    box(g, 0xf3d9a4, w, 3.6, d, 0, 1.8); box(g, 0xa4452c, w + 0.3, 0.5, d + 0.3, 0, 3.8);
    for (let x = -w / 2 + 2; x < w / 2; x += 3) box(g, 0x2b6f9e, 1.4, 1.3, 0.1, x, 2, d / 2);
    box(g, 0x1f6f4a, 2, 2.4, 0.15, 0, 1.2, d / 2);
    mesh(g, CYL, 0x888888, 0.1, 6, 0.1, w / 2 - 1, 3, d / 2 - 0.3); box(g, 0xc1272d, 1.5, 0.9, 0.05, w / 2 - 0.2, 5.5, d / 2 - 0.3);
  },
  fountain(g, w) {
    mesh(g, CYL, 0x1d8a99, w, 0.7, w, 0, 0.35); mesh(g, CYL, 0x8ed1e8, w * 0.85, 0.72, w * 0.85, 0, 0.36);
    mesh(g, CYL, 0xf4e1c1, 0.6, 1.8, 0.6, 0, 0.9); mesh(g, CYL, 0x1d8a99, 1.6, 0.2, 1.6, 0, 1.7);
  },
  stall(g, w, d, i) {
    box(g, 0x8d5a34, w, 0.9, d, 0, 0.45);
    for (let k = 0; k < 6; k++) mesh(g, BALL, [0xf77f00, 0xd62828, 0x80b918][k % 3], 0.4, 0.4, 0.4, ((k % 3) - 1) * w * 0.3, 1.05, (k < 3 ? -1 : 1) * d * 0.2);
    for (const x of [-w / 2, w / 2]) box(g, 0x5b3a29, 0.1, 2.2, 0.1, x, 1.1, 0);
    box(g, i % 2 ? 0xd62828 : 0x2a9d8f, w + 0.3, 0.12, d + 0.3, 0, 2.25);
  },
  lamp(g) { mesh(g, CYL, 0x333333, 0.18, 3, 0.18, 0, 1.5); mesh(g, BALL, 0xffe08a, 0.5, 0.5, 0.5, 0, 3.1); box(g, 0x333333, 0.5, 0.1, 0.5, 0, 3.4); },
  palm(g) {
    mesh(g, CYL, 0x9c7248, 0.5, 4, 0.5, 0, 2);
    for (let k = 0; k < 6; k++) { const leaf = new THREE.Group(); leaf.position.y = 4; leaf.rotation.y = (k * Math.PI) / 3; box(leaf, 0x3a8d3f, 0.4, 0.08, 2, 0, -0.15, 0.9).rotation.x = 0.3; g.add(leaf); }
  },
  tree(g) { mesh(g, CYL, 0x7a5230, 0.6, 1.8, 0.6, 0, 0.9); mesh(g, BALL, 0x4f9d45, 2.6, 2.2, 2.6, 0, 2.7); },
  car(g, w, d, i) {
    const along = w > d, c = new THREE.Group();
    box(c, i % 2 ? 0xd62828 : 0x3a86ff, 4, 0.7, 2, 0, 0.7); box(c, 0xdfeef7, 2.1, 0.6, 1.8, -0.2, 1.3);
    for (const x of [-1.3, 1.3]) for (const z of [-0.95, 0.95]) mesh(c, CYL, 0x222222, 0.8, 0.25, 0.8, x, 0.4, z).rotation.x = Math.PI / 2;
    if (!along) c.rotation.y = Math.PI / 2;
    g.add(c);
  },
  bench(g, w, d) { box(g, 0xa9744f, w, 0.15, d, 0, 0.55); box(g, 0xa9744f, w, 0.5, 0.15, 0, 0.95, -d / 2 + 0.1); for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) box(g, 0x444444, 0.15, 0.55, d, x, 0.27); },
  slide(g, w, d) {
    box(g, 0xffb703, w * 0.8, 0.15, d * 0.75, 0, 1.1, 0.5).rotation.x = 0.42;
    box(g, 0x219ebc, w, 0.2, 1.4, 0, 2.1, -d / 2 + 0.7);
    for (const x of [-0.8, 0.8]) for (const z of [-d / 2 + 0.1, -d / 2 + 1.3]) box(g, 0xfb5607, 0.15, 2.8, 0.15, x, 1.4, z);
  },
  sandbox(g, w, d) { box(g, 0x8d5a34, w, 0.45, d, 0, 0.22); box(g, 0xf4d58d, w - 0.5, 0.48, d - 0.5, 0, 0.24); mesh(g, CONE, 0xe9c46a, 1.6, 1, 1.6, 0.5, 0.9, 0.3); },
  goal(g, w, d) {
    for (const z of [-d / 2, d / 2]) mesh(g, CYL, 0xffffff, 0.2, 2.2, 0.2, 0, 1.1, z);
    box(g, 0xffffff, 0.2, 0.2, d, 0, 2.2);
    for (let z = -d / 2 + 0.6; z < d / 2; z += 0.6) box(g, 0xdddddd, 0.04, 2.2, 0.04, 0, 1.1, z);
  },
};

export function buildMap(map) {
  const world = new THREE.Group(), s = map.size;
  box(world, map.ground, s + 16, 0.2, s + 16, 0, -0.11);
  // paving lines and sidewalks
  for (let i = -s / 2 + 4; i < s / 2; i += 4) { box(world, 0xffffff, s, 0.005, 0.06, 0, 0, i).material = mat(0x8c7b6b); box(world, 0x8c7b6b, 0.06, 0.005, s, i, 0, 0); }
  for (const k of [-1, 1]) {
    box(world, 0xbfb3a0, s, 0.06, 1.6, 0, 0.02, k * (s / 2 - 0.8));
    box(world, 0xbfb3a0, 1.6, 0.06, s, k * (s / 2 - 0.8), 0.025, 0);
    // boundary walls; the camera-side wall is kept low
    const north = k < 0;
    box(world, map.wall, s + 1, north ? 2.4 : 0.6, 0.6, 0, north ? 1.2 : 0.3, k * (s / 2 + 0.3));
    box(world, map.wall, 0.6, 1.4, s + 1, k * (s / 2 + 0.3), 0.7, 0);
  }
  map.obstacles.forEach(([type, x, z, w, d], i) => {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    BUILD[type](g, w, d, i);
    if (['house', 'villa', 'shop'].includes(type)) g.scale.y = 0.8;
    if (['house', 'villa', 'shop', 'school', 'tree'].includes(type)) {
      // own material copies, so this one building can turn see-through
      const own = new Map();
      g.traverse((o) => { if (o.isMesh) { if (!own.has(o.material)) own.set(o.material, o.material.clone()); o.material = own.get(o.material); } });
      (world.userData.tall ??= []).push({ x, z, w, d, materials: [...own.values()], faded: false });
    }
    world.add(g);
  });
  return world;
}

/** Buildings between the camera and the player become translucent. */
export function fadeOccluders(world, p) {
  for (const o of world.userData.tall ?? []) {
    const hide = Math.abs(p.x - o.x) < o.w / 2 + 1.5 && p.z < o.z && p.z > o.z - o.d / 2 - 5;
    if (hide === o.faded) continue;
    o.faded = hide;
    for (const m of o.materials) { m.transparent = hide; m.opacity = hide ? 0.3 : 1; m.depthWrite = !hide; m.needsUpdate = true; }
  }
}

export function makeBottle() {
  const b = new THREE.Group();
  const glass = new THREE.MeshLambertMaterial({ color: 0x5fd3ff, emissive: 0x135a78, transparent: true, opacity: 0.85 });
  const body = new THREE.Mesh(CYL, glass); body.scale.set(0.34, 0.65, 0.34); b.add(body);
  const neck = new THREE.Mesh(CONE, glass); neck.scale.set(0.34, 0.28, 0.34); neck.position.y = 0.45; b.add(neck);
  mesh(b, CYL, 0xd62828, 0.14, 0.12, 0.14, 0, 0.6);
  mesh(b, CYL, 0xffffff, 0.36, 0.2, 0.36, 0, -0.02);
  return b;
}

const SHIRTS = [0xef476f, 0x118ab2, 0x06d6a0, 0xffd166, 0x9b5de5, 0xf77f00, 0x2a9d8f, 0xe63946, 0x457b9d, 0x80b918, 0xff70a6, 0x6d597a];

function label(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 34px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 7; g.strokeStyle = '#000'; g.strokeText(text, 128, 32); g.fillStyle = color; g.fillText(text, 128, 32);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  sprite.scale.set(2.6, 0.65, 1); sprite.position.y = 2.55; sprite.renderOrder = 2;
  return sprite;
}

export function makeCharacter(name, index, isMe) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const shirt = SHIRTS[index % SHIRTS.length], skin = [0xc68642, 0xe0ac69, 0x8d5524][index % 3];
  box(body, shirt, 0.6, 0.65, 0.36, 0, 1.05);
  mesh(body, BALL, skin, 0.5, 0.5, 0.5, 0, 1.65);
  mesh(body, BALL, 0x2b1a10, 0.52, 0.26, 0.52, 0, 1.86);
  for (const x of [-0.1, 0.1]) box(body, 0x111111, 0.06, 0.06, 0.03, x, 1.68, 0.24);
  const limb = (x, y, color, w, len) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
    box(pivot, color, w, len, w, 0, -len / 2); body.add(pivot); return pivot;
  };
  const legs = [limb(-0.16, 0.75, 0x264653, 0.22, 0.75), limb(0.16, 0.75, 0x264653, 0.22, 0.75)];
  const arms = [limb(-0.4, 1.33, skin, 0.16, 0.6), limb(0.4, 1.33, skin, 0.16, 0.6)];
  const bottle = makeBottle(); bottle.position.set(0, -0.68, 0.05); bottle.rotation.x = Math.PI; bottle.visible = false; arms[1].add(bottle);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.82, 24), new THREE.MeshBasicMaterial({ color: isMe ? 0xffffff : shirt }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; root.add(ring);
  const marker = makeBottle(); marker.position.y = 3.25; marker.scale.setScalar(1.3); marker.visible = false; root.add(marker);
  root.add(label(name, isMe ? '#ffd166' : '#ffffff'));

  let phase = 0, hitT = 0, swingT = 0, t = 0;
  return {
    root, color: shirt,
    hit() { hitT = 0.7; },
    swing() { swingT = 0.35; },
    /** Animates idle / walk / run / hit / hold. Returns true on each footfall. */
    animate(dt, speed, holding) {
      t += dt; hitT = Math.max(0, hitT - dt); swingT = Math.max(0, swingT - dt);
      const before = Math.floor(phase / Math.PI);
      phase += dt * speed * 2.1;
      const running = speed > 4;
      const amp = speed > 0.2 ? (running ? 1 : 0.55) : 0;
      const s = Math.sin(phase) * amp;
      legs[0].rotation.x = s; legs[1].rotation.x = -s;
      arms[0].rotation.x = -s; arms[1].rotation.x = s;
      body.position.y = amp ? Math.abs(Math.cos(phase)) * (running ? 0.1 : 0.04) : Math.sin(t * 2.5) * 0.02;
      body.rotation.x = running ? 0.18 : 0;
      if (holding) arms[1].rotation.x = swingT ? -1.2 : -2.5 + Math.sin(t * 6) * 0.15;
      if (swingT) arms[1].rotation.x = -2.8 + (1 - swingT / 0.35) * 2.4;
      body.rotation.z = hitT ? Math.sin(hitT * 30) * 0.35 * (hitT / 0.7) : 0;
      if (hitT) { body.rotation.x = -0.45 * (hitT / 0.7); arms[0].rotation.x = -2; }
      bottle.visible = holding; marker.visible = holding; marker.rotation.y += dt * 3;
      marker.position.y = 3.25 + Math.sin(t * 5) * 0.15;
      ring.material.color.setHex(holding ? 0xff1744 : isMe ? 0xffffff : shirt);
      ring.scale.setScalar(holding ? 1.25 + Math.sin(t * 8) * 0.1 : 1);
      return amp > 0 && Math.floor(phase / Math.PI) !== before;
    },
  };
}

export { THREE };
