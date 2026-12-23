/**
 * Small synthesised sounds, no files: every racket hit is a plucked string whose pitch says how
 * well the shuttle was struck, plus the shuttle landing and a crowd swell. Also the phone's buzz.
 */
let ctx: AudioContext | null = null;

export function unlockAudio() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch { ctx = null; }
}

/** How a shot was struck. `q` runs from 0 (dead centre) to 1 (the edge of the timing window). */
export interface Strike { q: number; perfect: boolean; mishit: boolean }

/** Pitch of a string hit, Hz: a mishit is lowest, then it climbs the closer the timing, and Perfect rings on top. */
export function hitPitch({ q, perfect, mishit }: Strike): number {
  if (mishit) return 185;
  if (perfect) return 1320;
  const clean = 1 - Math.max(0, Math.min(1, q));
  return 330 * Math.pow(880 / 330, clean);
}

function play(buf: AudioBuffer, gain: number, delay = 0, filter?: BiquadFilterNode) {
  if (!ctx) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  g.gain.value = gain;
  (filter ? src.connect(filter) : src).connect(g).connect(ctx.destination);
  src.start(ctx.currentTime + delay);
}

function noise(dur: number, freq: number, q: number, gain: number, delay = 0) {
  if (!ctx) return;
  const n = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  play(buf, gain, delay, f);
}

/**
 * One plucked string (Karplus-Strong): a burst of noise circulating in a delay line one period
 * long. `ring` is roughly how long it sounds in seconds; `bright` 0..1 is how crisp the pluck is.
 */
export function pluck(rate: number, freq: number, ring: number, bright: number, rand: () => number = Math.random): Float32Array<ArrayBuffer> {
  const n = Math.floor(rate * ring), out = new Float32Array(n);
  // The averaging below delays by half a sample, and the period is rarely a whole number of them.
  const period = rate / freq - 0.5, len = Math.floor(period), frac = period - len;
  const line = new Float32Array(len + 1);
  let lp = 0, mean = 0;
  for (let i = 0; i <= len; i++) { lp += (rand() * 2 - 1 - lp) * (0.25 + 0.75 * bright); line[i] = lp; mean += lp / (len + 1); }
  let top = 1e-6;
  for (let i = 0; i <= len; i++) { line[i]! -= mean; top = Math.max(top, Math.abs(line[i]!)); }
  for (let i = 0; i <= len; i++) line[i]! /= top;
  // Lose 60 dB over the ring, whatever the pitch.
  const loss = Math.pow(0.001, 1 / (freq * ring));
  const at = (i: number) => (i < 0 ? 0 : i <= len ? line[i]! : out[i]!);
  for (let i = 0; i < n; i++) {
    if (i <= len) { out[i] = line[i]!; continue; }
    const a = at(i - len) * (1 - frac) + at(i - len - 1) * frac;
    const b = at(i - len - 1) * (1 - frac) + at(i - len - 2) * frac;
    out[i] = loss * 0.5 * (a + b);
  }
  // No click at the end.
  const tail = Math.min(n, Math.floor(rate * 0.01));
  for (let i = 0; i < tail; i++) out[n - 1 - i]! *= i / tail;
  return out;
}

function string(freq: number, ring: number, bright: number, gain: number, delay = 0) {
  if (!ctx) return;
  const data = pluck(ctx.sampleRate, freq, ring, bright);
  const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buf.copyToChannel(data, 0);
  play(buf, gain, delay);
}

export const sfx = {
  /** A racket hit. Your own shots are full volume; everyone else's sit behind them. */
  hit(pace: 'soft' | 'drive' | 'smash', strike: Strike, mine: boolean) {
    const loud = (pace === 'smash' ? 0.9 : pace === 'drive' ? 0.65 : 0.5) * (mine ? 1 : 0.4);
    // Other players' shots carry no timing, so they get one steady middle note.
    const f = (mine ? hitPitch(strike) : 587) * (0.985 + Math.random() * 0.03);
    if (mine && strike.mishit) {
      // Off the frame: a slack string, slightly out of tune with itself, that dies at once.
      string(f, 0.2, 0.3, loud);
      string(f * 1.07, 0.14, 0.3, loud * 0.6);
      return;
    }
    const ring = pace === 'smash' ? 0.34 : 0.26;
    string(f, ring, pace === 'soft' ? 0.6 : 1, loud);
    // The shuttle's cork leaving the strings.
    noise(0.02, 4200, 0.8, loud * 0.5);
    if (mine && strike.perfect) string(f * 1.5, 0.45, 0.9, loud * 0.45, 0.012);
  },
  /** The shuttle touching down: a light feathery tap. */
  land() { noise(0.05, 2200, 0.9, 0.25); },
  crowd(size: number) { noise(0.9 + size * 0.04, 900, 0.3, Math.min(0.5, 0.08 + size * 0.02)); },
};

/** Whether this browser can vibrate at all. Safari on iPhone and iPad can't. */
export const canBuzz = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

export const haptics = { on: true };

export function buzz(ms: number | number[]) {
  if (!haptics.on) return;
  try { navigator.vibrate?.(ms); } catch { /* not allowed here */ }
}
