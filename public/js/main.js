import { THREE, buildMap, fadeOccluders, makeCharacter, makeBottle } from './scene.js';
import * as audio from './audio.js';
import { Game, movePlayer, sanitizeInput, DT, SPEEDS } from '/shared/game.js';
import { Bot } from '/shared/bots.js';
import { MAPS, MAP_IDS } from '/shared/maps.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, s = localStorage) { try { return s.getItem(k); } catch { return null; } },
  set(k, v, s = localStorage) { try { v === null ? s.removeItem(k) : s.setItem(k, v); } catch { /* private mode */ } },
};

const SCREENS = ['menu', 'join', 'practice', 'settings', 'lobby', 'pause', 'results'];
function show(id) {
  for (const s of SCREENS) $(s).hidden = s !== id;
}
let toastTimer;
function toast(text) {
  $('toast').textContent = text; $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3000);
}

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 200);
scene.add(new THREE.HemisphereLight(0xffffff, 0x886a55, 2.2));
const sun = new THREE.DirectionalLight(0xfff1d0, 1.4); sun.position.set(8, 20, 12); scene.add(sun);
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 62 : 48;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

let world = null, worldId = null;
function setMap(id) {
  if (worldId === id) return;
  if (world) scene.remove(world);
  world = buildMap(MAPS[id]); worldId = id; scene.add(world);
  scene.background = new THREE.Color(MAPS[id].sky);
}
setMap('medina');

// ---------- session state ----------
let session = null;   // { id, key, code } for online play
let room = null;
let match = null;     // the round being played or watched
const names = new Map();

function newMatch({ mode, mapId, myId, speed, game, bots }) {
  endMatch();
  setMap(mapId);
  match = {
    mode, mapId, myId, speedMul: SPEEDS[speed] ?? 1, game, bots,
    chars: new Map(), latest: null, buffer: [], me: null, pending: [], seq: 0,
    acc: 0, paused: false, fly: null, lastCount: null, chaseT: 0, over: false,
  };
  show(null);
  $('hud').hidden = false; $('big').textContent = ''; $('banner').textContent = '';
}
function endMatch() {
  if (!match) return;
  for (const c of match.chars.values()) scene.remove(c.root);
  if (match.fly) scene.remove(match.fly.mesh);
  match = null; $('hud').hidden = true; resetStick();
}

// ---------- input ----------
const stick = { x: 0, z: 0, id: null };
let sprintHeld = false;
const keys = new Set();
const knob = $('joystick').firstElementChild;
function moveStick(e) {
  const r = $('joystick').getBoundingClientRect(), max = r.width / 2 - 10;
  let dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
  const len = Math.hypot(dx, dy);
  if (len > max) { dx *= max / len; dy *= max / len; }
  stick.x = dx / max; stick.z = dy / max;
  knob.style.transform = `translate(${dx}px,${dy}px)`;
}
function resetStick() { stick.x = stick.z = 0; stick.id = null; knob.style.transform = ''; sprintHeld = false; }
$('joystick').addEventListener('pointerdown', (e) => { stick.id = e.pointerId; $('joystick').setPointerCapture(e.pointerId); moveStick(e); });
$('joystick').addEventListener('pointermove', (e) => { if (e.pointerId === stick.id) moveStick(e); });
for (const ev of ['pointerup', 'pointercancel']) {
  $('joystick').addEventListener(ev, (e) => { if (e.pointerId === stick.id) { stick.x = stick.z = 0; stick.id = null; knob.style.transform = ''; } });
  $('btn-sprint').addEventListener(ev, () => { sprintHeld = false; });
}
$('btn-sprint').addEventListener('pointerdown', (e) => { $('btn-sprint').setPointerCapture(e.pointerId); sprintHeld = true; });
addEventListener('keydown', (e) => {
  if (!match || e.target.tagName === 'INPUT') return;
  if (e.code === 'Escape') return togglePause(!match.paused);
  keys.add(e.code); if (e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); resetStick(); });
addEventListener('contextmenu', (e) => e.preventDefault());
function readInput() {
  if (match.paused) return { x: 0, z: 0, sprint: false };
  const k = (...c) => (c.some((x) => keys.has(x)) ? 1 : 0);
  const x = stick.x + k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft', 'KeyQ');
  const z = stick.z + k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp', 'KeyZ');
  return sanitizeInput({ x, z, sprint: sprintHeld || keys.has('Space') || keys.has('ShiftLeft') });
}

// ---------- online ----------
const socket = window.io({ autoConnect: true });
const request = (event, data) => new Promise((resolve) => {
  if (!socket.connected) return resolve({ error: 'Not connected to the server.' });
  socket.timeout(6000).emit(event, data, (err, res) => resolve(err ? { error: 'The server did not answer.' } : res));
});
const myName = () => $('name').value.trim() || 'Player';
function saveSession(s) { session = s; store.set('qer3a-session', s && JSON.stringify(s), sessionStorage); }

async function enter(event, data = {}) {
  audio.unlock(); store.set('name', myName());
  const res = await request(event, { ...data, name: myName(), account: store.get('account') });
  if (res.error) return toast(res.error);
  store.set('account', res.account);
  saveSession({ id: res.id, key: res.key, code: res.room.code });
  showStats(res.stats);
  endMatch(); show('lobby'); renderRoom(res.room);
}
function leaveRoom() {
  if (session) socket.emit('leave', {}, () => {});
  saveSession(null); room = null; endMatch(); show('menu'); refreshStats();
}
function showStats(s) {
  $('stats').textContent = s?.games ? `${s.games} games · survived ${s.survived} · ${s.hits} hits` : '';
}
async function refreshStats() {
  const account = store.get('account');
  if (account) showStats((await request('stats', { account })).stats);
}

function renderRoom(info) {
  room = info;
  for (const m of info.members) names.set(m.id, m.name);
  $('l-code').textContent = info.code;
  $('l-players').replaceChildren(...info.members.map((m) => {
    const li = document.createElement('li');
    li.textContent = `${m.connected ? '🟢' : '🔴'} ${m.name}${m.id === info.host ? ' 👑' : ''}${m.id === session?.id ? ' (you)' : ''}`;
    li.className = m.connected ? '' : 'off';
    return li;
  }));
  const host = info.host === session?.id, s = info.settings;
  $('l-map').value = s.map; $('l-duration').value = s.duration; $('l-max').value = s.maxPlayers;
  $('l-speed').value = s.speed; $('l-public').checked = s.isPublic;
  for (const el of $('l-settings').querySelectorAll('select,input')) el.disabled = !host || info.running;
  const online = info.members.filter((m) => m.connected).length;
  $('btn-start').hidden = !host;
  $('btn-start').disabled = online < 2 || info.running;
  $('l-status').textContent = online < 2 ? 'Waiting for at least one more player…'
    : info.startsIn != null ? `Public match starts in ${Math.ceil(info.startsIn / 1000)} s`
    : host ? `${online} players ready` : 'Waiting for the host to start…';
  if (!match) setMap(s.map);
}

socket.on('room', (info) => { if (session) renderRoom(info); });
socket.on('state', (snap) => {
  if (!session) return;
  if (!match || match.mode !== 'online' || (match.over && snap.phase !== 'ended')) {
    if (snap.phase === 'ended') return;
    newMatch({ mode: 'online', mapId: room.settings.map, myId: session.id, speed: room.settings.speed });
  }
  match.latest = snap;
  match.buffer.push({ t: performance.now(), snap });
  if (match.buffer.length > 30) match.buffer.shift();
  reconcile(snap);
});
socket.on('events', (events) => { if (match?.mode === 'online') events.forEach(onTransfer); });
socket.on('results', (res) => { if (session) showResults(res, 'online'); });
socket.on('disconnect', () => { if (session) toast('Connection lost. Reconnecting…'); });
socket.on('connect', async () => {
  if (!session) return refreshStats();
  const res = await request('rejoin', session);
  if (res.error) { saveSession(null); endMatch(); show('menu'); return toast(res.error); }
  renderRoom(res.room);
  if (match?.mode === 'online') { match.pending = []; match.seq = 0; match.me = null; }
  if (res.results) showResults(res.results, 'online');
  else if (!res.room.running) { endMatch(); show('lobby'); }
});

/** Start from the server's position, then replay the inputs it has not processed yet. */
function reconcile(snap) {
  const mine = snap.players.find((p) => p.id === match.myId);
  if (!mine) return;
  match.pending = match.pending.filter((i) => i.seq > snap.ack);
  const prev = match.me;
  const me = { ...mine };
  if (snap.phase === 'playing') for (const i of match.pending) movePlayer(me, i, MAPS[match.mapId], match.speedMul, snap.holder === me.id);
  me.ex = prev ? prev.x + prev.ex - me.x : 0; // visual error, smoothed out over a few frames
  me.ez = prev ? prev.z + prev.ez - me.z : 0;
  if (Math.hypot(me.ex, me.ez) > 3) me.ex = me.ez = 0;
  match.me = me;
}

// ---------- practice ----------
let practiceCfg = null;
function startPractice() {
  audio.unlock(); leaveRoomQuietly();
  practiceCfg = { map: $('p-map').value, bots: Number($('p-bots').value), duration: Number($('p-duration').value), speed: $('p-speed').value };
  const game = new Game({ map: practiceCfg.map, duration: practiceCfg.duration, speed: practiceCfg.speed });
  game.addPlayer('me', myName()); names.set('me', myName());
  const bots = [];
  const botNames = ['Amine', 'Salma', 'Yassine', 'Imane', 'Hamza', 'Nada', 'Reda', 'Aya', 'Anas', 'Lina', 'Saad'];
  for (let i = 0; i < practiceCfg.bots; i++) {
    const id = `bot${i}`;
    game.addPlayer(id, `${botNames[i]} 🤖`); names.set(id, `${botNames[i]} 🤖`);
    bots.push(new Bot(id, game.map));
  }
  newMatch({ mode: 'practice', mapId: practiceCfg.map, myId: 'me', speed: practiceCfg.speed, game, bots });
  match.latest = game.snapshot();
}
function leaveRoomQuietly() {
  if (session) socket.emit('leave', {}, () => {});
  saveSession(null); room = null;
}

// ---------- events and results ----------
function onTransfer(e) {
  const from = match.chars.get(e.from), to = match.chars.get(e.to);
  if (e.from) {
    from?.swing(); to?.hit(); audio.play('impact'); audio.play('transfer');
    navigator.vibrate?.(e.to === match.myId ? 200 : 40);
    if (from && to) {
      const mesh = makeBottle(); scene.add(mesh);
      if (match.fly) scene.remove(match.fly.mesh);
      match.fly = { mesh, a: from.root.position.clone(), b: to.root.position, t: 0 };
    }
  }
}

function showResults(res, mode) {
  if (match) { match.over = true; $('hud').hidden = true; resetStick(); }
  const myId = mode === 'online' ? session.id : 'me';
  const mine = res.ranking.find((r) => r.id === myId);
  const winner = res.ranking.find((r) => r.id === res.winner);
  $('r-title').textContent = winner ? `🏆 ${winner.name} wins!` : res.cancelled ? 'Round cancelled' : 'Round over';
  const loser = res.ranking.find((r) => r.id === res.loser);
  $('r-sub').textContent = res.cancelled ? 'Not enough players left to finish.' : loser ? `${loser.name} was left holding the qer3a. Everyone else survived.` : '';
  $('r-body').replaceChildren(...res.ranking.map((r) => {
    const tr = document.createElement('tr');
    tr.className = `${r.id === myId ? 'me' : ''} ${r.id === res.loser ? 'loser' : ''}`;
    for (const v of [r.rank, `${r.id === res.loser ? '🍾 ' : ''}${r.name}`, r.holds, r.hits, `${r.holdTime}s`]) {
      const td = document.createElement('td'); td.textContent = v; tr.append(td);
    }
    return tr;
  }));
  if (mine) audio.play(mine.survived ? 'victory' : 'lose');
  show('results');
}

// ---------- pause ----------
function togglePause(on) {
  if (!match || match.over) return;
  match.paused = on; keys.clear(); resetStick();
  $('pause-note').textContent = match.mode === 'online' ? 'The online round keeps going while you are here!' : '';
  show(on ? 'pause' : null);
}

// ---------- main loop ----------
function fixedStep() {
  if (match.over) return;
  if (match.mode === 'practice') {
    if (match.paused) return;
    const { game } = match;
    game.players.get('me').input = readInput();
    for (const b of match.bots) game.players.get(b.id).input = b.input(game, DT);
    game.step(DT);
    game.takeEvents().forEach(onTransfer);
    match.latest = game.snapshot();
    if (game.phase === 'ended') showResults(game.results(), 'practice');
  } else if (match.latest?.phase === 'playing' && socket.connected && match.me) {
    const input = { seq: ++match.seq, ...readInput() };
    socket.emit('input', input);
    match.pending.push(input);
    if (match.pending.length > 60) match.pending.shift();
    movePlayer(match.me, input, MAPS[match.mapId], match.speedMul, match.latest.holder === match.myId);
  }
}

/** Where to draw each player: others are shown 100 ms in the past and interpolated. */
function poses() {
  const snap = match.latest;
  if (match.mode === 'practice') return snap.players;
  const at = performance.now() - 100, buf = match.buffer;
  let a = buf[0], b = buf[buf.length - 1];
  for (let i = buf.length - 1; i > 0; i--) if (buf[i - 1].t <= at) { a = buf[i - 1]; b = buf[i]; break; }
  const f = b.t > a.t ? Math.max(0, Math.min(1, (at - a.t) / (b.t - a.t))) : 1;
  return snap.players.map((p) => {
    if (p.id === match.myId && match.me) return { ...p, ...match.me, x: match.me.x + match.me.ex, z: match.me.z + match.me.ez, active: p.active };
    const p0 = a.snap.players.find((q) => q.id === p.id), p1 = b.snap.players.find((q) => q.id === p.id);
    if (!p0 || !p1) return p;
    return { ...p, x: p0.x + (p1.x - p0.x) * f, z: p0.z + (p1.z - p0.z) * f, dir: p1.dir, speed: p1.speed };
  });
}

function drawMinimap(list, holder) {
  const g = $('minimap').getContext('2d'), map = MAPS[match.mapId], k = 130 / map.size;
  g.clearRect(0, 0, 130, 130);
  g.fillStyle = 'rgba(255,255,255,.35)';
  for (const [, x, z, w, d] of map.obstacles) g.fillRect((x - w / 2 + map.size / 2) * k, (z - d / 2 + map.size / 2) * k, w * k, d * k);
  for (const p of list) {
    if (!p.active) continue;
    g.fillStyle = p.id === holder ? '#ff1744' : p.id === match.myId ? '#ffd166' : '#fff';
    g.beginPath(); g.arc((p.x + map.size / 2) * k, (p.z + map.size / 2) * k, p.id === holder ? 6 : 4, 0, 7); g.fill();
  }
}

const camTarget = new THREE.Vector3();
function frame(dt) {
  const snap = match.latest;
  if (!snap) return;
  const list = poses();
  const seen = new Set();
  list.forEach((p, i) => {
    let c = match.chars.get(p.id);
    if (!c) {
      c = makeCharacter(names.get(p.id) ?? 'Player', i, p.id === match.myId);
      c.root.position.set(p.x, 0, p.z); match.chars.set(p.id, c); scene.add(c.root);
    }
    seen.add(p.id);
    c.root.visible = p.active;
    c.root.position.set(p.x, 0, p.z);
    let turn = p.dir - c.root.rotation.y;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    c.root.rotation.y += turn * Math.min(1, dt * 15);
    const footfall = c.animate(dt, match.over ? 0 : p.speed, snap.holder === p.id);
    if (footfall && p.id === match.myId) audio.play(p.speed > 4 ? 'run' : 'step');
    c.root.children.at(-1).material.opacity = p.active ? 1 : 0.3;
  });
  for (const [id, c] of match.chars) if (!seen.has(id)) { scene.remove(c.root); match.chars.delete(id); }

  if (match.me) { const fade = Math.exp(-dt * 10); match.me.ex *= fade; match.me.ez *= fade; }
  if (match.fly) {
    const f = match.fly; f.t += dt / 0.4;
    f.mesh.position.lerpVectors(f.a, f.b, Math.min(1, f.t)); f.mesh.position.y = 1.4 + Math.sin(Math.PI * Math.min(1, f.t)) * 2;
    f.mesh.rotation.x += dt * 18;
    if (f.t >= 1) { scene.remove(f.mesh); match.fly = null; }
  }

  const me = list.find((p) => p.id === match.myId) ?? list[0];
  if (me) {
    camTarget.lerp(new THREE.Vector3(me.x, 0, me.z), Math.min(1, dt * 8));
    camera.position.set(camTarget.x, 15, camTarget.z + 9);
    fadeOccluders(world, me);
    camera.lookAt(camTarget.x, 0.5, camTarget.z - 1);
    const s = `${Math.round(me.stamina * 100)}%`;
    $('stamina').style.setProperty('--v', s);
  }

  const t = Math.ceil(snap.timeLeft);
  $('timer').textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  $('count').textContent = `👥 ${list.filter((p) => p.active).length}`;
  const mine = snap.holder === match.myId;
  $('banner').textContent = !snap.holder ? '' : mine
    ? (snap.cooldown > 0 ? `🍾 You have it! Wait ${snap.cooldown.toFixed(1)}s` : '🍾 You have the qer3a. Catch someone!')
    : `🍾 ${names.get(snap.holder) ?? '?'} has the qer3a. Run!`;
  $('banner').classList.toggle('mine', mine);

  const count = snap.phase === 'countdown' ? Math.ceil(snap.countdown) : snap.phase === 'playing' && t <= 10 ? t : 0;
  $('big').textContent = count > 0 ? count : '';
  if (count !== match.lastCount) {
    if (count > 0) audio.play('tick');
    else if (match.lastCount && snap.phase === 'playing') audio.play('go');
    match.lastCount = count;
  }
  // heartbeat while the chaser is close
  const holder = list.find((p) => p.id === snap.holder);
  match.chaseT -= dt;
  if (holder && me && !mine && match.chaseT <= 0 && !match.over) {
    const d = Math.hypot(holder.x - me.x, holder.z - me.z);
    if (d < 8) { audio.play('chase'); match.chaseT = 0.35 + d * 0.07; }
  }
  drawMinimap(list, snap.holder);
}

let last = performance.now(), idle = 0;
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (match) {
    match.acc += dt;
    while (match && match.acc >= DT) { match.acc -= DT; fixedStep(); }
    if (match) frame(dt);
  } else {
    idle += dt * 0.08;
    camera.position.set(Math.sin(idle) * 30, 22, Math.cos(idle) * 30); camera.lookAt(0, 0, 0);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---------- UI wiring ----------
for (const id of ['p-map', 'l-map']) $(id).append(...MAP_IDS.map((m) => new Option(MAPS[m].name, m)));
$('l-max').append(...Array.from({ length: 11 }, (_, i) => new Option(i + 2)));
$('name').value = $('join-name').value = store.get('name') ?? '';
$('name').oninput = () => { $('join-name').value = $('name').value; };
$('join-name').oninput = () => { $('name').value = $('join-name').value; };
for (const b of document.querySelectorAll('.back')) b.onclick = () => show('menu');
$('btn-play').onclick = $('btn-quick').onclick = () => enter('quick');
$('btn-create').onclick = () => enter('create');
$('btn-join').onclick = () => show('join');
$('btn-join-go').onclick = () => {
  const code = $('code').value.trim();
  if (code.length !== 6) return toast('The code has 6 characters.');
  enter('join', { code });
};
$('btn-practice').onclick = () => show('practice');
$('btn-practice-go').onclick = startPractice;
$('btn-settings').onclick = () => show('settings');
for (const [prefix, key] of [['s', 'sfx'], ['s', 'music'], ['m', 'sfx'], ['m', 'music']]) {
  const el = $(`${prefix}-${key}`); el.checked = audio.prefs[key];
  el.onchange = () => { audio.unlock(); audio.setPref(key, el.checked); $(`s-${key}`).checked = $(`m-${key}`).checked = el.checked; };
}
$('l-settings').onchange = async () => {
  const res = await request('settings', {
    map: $('l-map').value, duration: Number($('l-duration').value), maxPlayers: Number($('l-max').value),
    speed: $('l-speed').value, isPublic: $('l-public').checked,
  });
  if (res.error) { toast(res.error); renderRoom(room); }
};
$('btn-start').onclick = async () => { audio.unlock(); const res = await request('start', {}); if (res.error) toast(res.error); };
$('btn-leave').onclick = leaveRoom;
$('btn-invite').onclick = async () => {
  const url = `${location.origin}/?room=${session.code}`;
  try {
    if (navigator.share) await navigator.share({ title: 'QER3A TAG', text: `Join my room ${session.code}`, url });
    else { await navigator.clipboard.writeText(url); toast('Invite link copied!'); }
  } catch (e) { if (e.name !== 'AbortError') toast(url); }
};
$('btn-pause').onclick = () => togglePause(true);
$('btn-resume').onclick = () => togglePause(false);
$('btn-quit').onclick = leaveRoom;
$('btn-lobby').onclick = () => {
  if (match?.mode === 'practice' || !session) { endMatch(); show(practiceCfg ? 'practice' : 'menu'); }
  else { endMatch(); show('lobby'); }
};
$('btn-again').onclick = async () => {
  if (!session) return startPractice();
  endMatch(); show('lobby');
  // the host restarts at once; everyone else waits in the lobby for the next round
  if (room?.host === session.id && !room.running) {
    const res = await request('start', {});
    if (res.error) toast(res.error);
  }
};

// invite links and page reloads
const invited = new URLSearchParams(location.search).get('room');
try { session = JSON.parse(store.get('qer3a-session', sessionStorage)); } catch { session = null; }
if (invited && invited.toUpperCase() !== session?.code) {
  session = null; $('code').value = invited.slice(0, 6).toUpperCase(); show('join');
}
