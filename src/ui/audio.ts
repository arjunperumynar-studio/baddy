/** Small synthesised sounds: racket hits by shot pace, the shuttle landing, a crowd swell. No files. */
let ctx: AudioContext | null = null;

export function unlockAudio() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch { ctx = null; }
}

function noise(dur: number, freq: number, q: number, gain: number, delay = 0) {
  if (!ctx) return;
  const n = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(ctx.currentTime + delay);
}

export const sfx = {
  hit(pace: 'soft' | 'drive' | 'smash', perfect: boolean) {
    noise(pace === 'smash' ? 0.12 : 0.07, pace === 'smash' ? 1800 : pace === 'drive' ? 2600 : 3400, 1.2, pace === 'smash' ? 1.4 : 0.8);
    if (perfect) noise(0.05, 6000, 4, 0.5, 0.01);
  },
  land() { noise(0.09, 400, 0.8, 0.7); },
  crowd(size: number) { noise(0.9 + size * 0.04, 900, 0.3, Math.min(0.5, 0.08 + size * 0.02)); },
};

export function buzz(ms: number | number[]) {
  try { navigator.vibrate?.(ms); } catch { /* not allowed here */ }
}
