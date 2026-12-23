// All sounds are synthesised with WebAudio, so there are no asset files to license or download.
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
export const prefs = { sfx: store('sfx') !== '0', music: store('music') === '1' };
export function setPref(key, on) { prefs[key] = on; store(key, on ? '1' : '0'); }

let ctx, noiseBuf, musicTimer, beat = 0;
export function unlock() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  musicTimer ??= setInterval(music, 210);
}

function tone(freq, dur, type = 'sine', vol = 0.2, delay = 0, slide = 0) {
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur);
}
function noise(dur, freq, vol) {
  const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(ctx.destination); s.start(t); s.stop(t + dur);
}

const SOUNDS = {
  step: () => noise(0.07, 500, 0.15),
  run: () => noise(0.08, 900, 0.22),
  impact: () => { noise(0.18, 1600, 0.8); tone(180, 0.18, 'square', 0.2, 0, 60); },
  transfer: () => tone(300, 0.35, 'triangle', 0.25, 0.08, 900),
  chase: () => { tone(110, 0.1, 'sine', 0.35); tone(110, 0.1, 'sine', 0.25, 0.16); },
  tick: () => tone(660, 0.12, 'square', 0.12),
  go: () => tone(990, 0.35, 'square', 0.15),
  victory: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.25, i * 0.14)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.35, 'sawtooth', 0.12, i * 0.2)),
};
export function play(name) { if (ctx && prefs.sfx) SOUNDS[name](); }

// Short original loop on a hijaz scale with a darbuka-like pulse.
const MELODY = [0, 1, 4, 5, 4, 1, 0, null, 7, 8, 7, 5, 4, 5, 4, null, 0, 4, 5, 7, 5, 4, 1, null, 4, 1, 0, -2, 0, null, 0, null];
function music() {
  if (!ctx || !prefs.music || document.hidden) return;
  const n = MELODY[beat % MELODY.length];
  if (n !== null) tone(293.66 * 2 ** (n / 12), 0.28, 'triangle', 0.07);
  if (beat % 4 === 0) tone(95, 0.16, 'sine', 0.22, 0, 50);
  if (beat % 4 === 2 || beat % 8 === 7) noise(0.05, 3000, 0.1);
  beat++;
}
