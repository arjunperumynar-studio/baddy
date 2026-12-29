/**
 * Every sound goes through `sfx`. The Classic set lives here, synthesised, with no files: every racket hit is a short, sharp pock whose
 * brightness says how well the shuttle was struck, plus shoes, the shuttle landing and applause. The Courtside set,
 * real recordings, is in courtside.ts, and Classic stands in for any part of it that isn't ready. Also the phone's buzz.
 */
import { VENUE, readSounds } from '../render/style';
import { SHOTS, type ShotKey } from '../sim/shots';
import { Courtside, ECHO, clipsFor, type Mood } from './courtside';

let ctx: AudioContext | null = null;
/** Ready-made applause: polite, warm and loud. */
let cheers: Samples[] | null = null;

export function unlockAudio() {
  try {
    wakeAudio();
    // The costly sounds are made now, on the tap that starts a match, not in the middle of a rally.
    output();
    void prepareCourtside();
    if (sounds === 'classic') cheers ??= [0.1, 0.45, 1].map((size) => applauseSound(ctx!.sampleRate, size));
  } catch { ctx = null; }
}

/** Just enough to make a sound: the applause waits for a match. */
export function wakeAudio() {
  try {
    ctx ??= new AudioContext();
    // Safari also has an 'interrupted' state, after a call for one.
    if (ctx.state !== 'running') void ctx.resume();
  } catch { ctx = null; }
}

/** How a shot was struck. `q` runs from 0 (dead centre) to 1 (the edge of the timing window). */
export interface Strike { q: number; perfect: boolean; mishit: boolean }

/**
 * Pitch of the pock, Hz: a mishit off the frame is lowest, then it climbs the closer the timing, and
 * a Perfect is highest. It is over too quickly to be heard as a note, only as dull or crisp.
 */
export function hitPitch({ q, perfect, mishit }: Strike): number {
  if (mishit) return 420;
  if (perfect) return 1500;
  return 720 + 480 * (1 - Math.max(0, Math.min(1, q)));
}

type Samples = Float32Array<ArrayBuffer>;
type Rand = () => number;
export type Pace = 'soft' | 'drive' | 'smash';

/** Noise through a band-pass (a two-pole state-variable filter), added to `out` with its own envelope. */
function hiss(out: Samples, rate: number, freq: number, width: number, gain: number, env: (t: number) => number, rand: Rand, from = 0) {
  const f = 2 * Math.sin(Math.PI * Math.min(freq, rate / 7) / rate);
  let low = 0, band = 0;
  for (let i = Math.floor(from * rate); i < out.length; i++) {
    const high = (rand() * 2 - 1) - low - width * band;
    band += f * high; low += f * band;
    out[i]! += band * gain * env(i / rate - from);
  }
}

/** Fades the last few milliseconds so a sound never ends on a click, and sets its loudest point. */
function finish(out: Samples, rate: number, peak: number): Samples {
  const tail = Math.min(out.length, Math.floor(rate * 0.008));
  for (let i = 0; i < tail; i++) out[out.length - 1 - i]! *= i / tail;
  let top = 1e-6;
  for (const v of out) top = Math.max(top, Math.abs(v));
  for (let i = 0; i < out.length; i++) out[i]! *= peak / top;
  return out;
}

/**
 * Racket on shuttle. A cork on tight strings is a knock, not a note: a click as they meet, a string
 * bed that rings at several unrelated pitches and is damped within a few hundredths of a second, and
 * a puff of air from the feathers. A smash adds weight and a crack; a mishit is wood and no strings.
 */
export function strikeSound(rate: number, pace: Pace, strike: Strike, rand: Rand = Math.random): Samples {
  const { perfect, mishit } = strike;
  const smash = pace === 'smash', soft = pace === 'soft';
  const out: Samples = new Float32Array(Math.floor(rate * (smash ? 0.17 : 0.12)));
  const f0 = hitPitch(strike) * (soft ? 0.9 : 1) * (0.97 + rand() * 0.06);
  // Pitch ratio, level and time to die away (to 1/e) of each way the string bed shakes.
  const modes: [number, number, number][] = mishit
    ? [[1, 1, 0.011], [1.83, 0.7, 0.008], [3.1, 0.35, 0.004]]
    : [[0.5, smash ? 0.75 : 0.25, 0.012], [1, 1, smash ? 0.012 : 0.01], [1.59, 0.55, 0.008], [2.14, 0.4, 0.006], [2.92, perfect ? 0.45 : 0.22, 0.005]];
  for (const [ratio, level, die] of modes) {
    let phase = rand() * 0.6;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      if (t > die * 9) break;
      // The strings are stretched at first, so the pitch starts high and settles at once.
      phase += (2 * Math.PI * f0 * ratio * (1 + 0.22 * Math.exp(-t / 0.003))) / rate;
      out[i]! += Math.sin(phase) * level * Math.exp(-t / die) * Math.min(1, t / 0.0004);
    }
  }
  const crisp = mishit ? 0.35 : soft ? 0.55 : smash ? 1.5 : 1;
  hiss(out, rate, mishit ? 1500 : perfect ? 5200 : 3800, 0.9, crisp * 1.1, (t) => Math.exp(-t / 0.0022), rand);
  hiss(out, rate, smash ? 2300 : 3000, 0.8, crisp * 0.28, (t) => Math.exp(-t / (smash ? 0.026 : 0.013)), rand);
  // Drive it a little, so a smash sounds hard rather than only loud.
  const drive = smash ? 2.2 : 1.2;
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i]! * drive);
  return finish(out, rate, 1);
}

/** The racket cutting the air in a smash. */
export function whooshSound(rate: number, rand: Rand = Math.random): Samples {
  const out: Samples = new Float32Array(Math.floor(rate * 0.16));
  hiss(out, rate, 900, 0.7, 1, (t) => Math.pow(Math.sin(Math.PI * Math.min(1, t / 0.16)), 3), rand);
  hiss(out, rate, 1900, 0.7, 0.5, (t) => Math.pow(Math.sin(Math.PI * Math.min(1, t / 0.16)), 6), rand);
  return finish(out, rate, 1);
}

/** The shuttle on the mat: the cork's tick and a brush of feathers. */
export function landSound(rate: number, rand: Rand = Math.random): Samples {
  const out: Samples = new Float32Array(Math.floor(rate * 0.12));
  for (let i = 0; i < out.length; i++) { const t = i / rate; out[i] = Math.sin(2 * Math.PI * 560 * t) * Math.exp(-t / 0.007) * 0.8; }
  hiss(out, rate, 2600, 0.9, 0.5, (t) => Math.exp(-t / 0.004), rand);
  hiss(out, rate, 4200, 0.8, 0.14, (t) => Math.exp(-t / 0.02), rand, 0.022);
  return finish(out, rate, 1);
}

/** A court shoe gripping the mat in a hard stop: a very short, uneven chirp. */
export function squeakSound(rate: number, rand: Rand = Math.random): Samples {
  const dur = 0.05 + rand() * 0.04, out: Samples = new Float32Array(Math.floor(rate * dur));
  const f = 1500 + rand() * 700;
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const u = i / out.length;
    phase += (2 * Math.PI * f * (1 + 0.16 * u + 0.012 * (rand() - 0.5))) / rate;
    out[i] = (Math.sin(phase) + 0.35 * Math.sin(2 * phase)) * Math.sin(Math.PI * Math.sqrt(u)) * (0.75 + 0.25 * Math.sin(i / rate * 2 * Math.PI * 130));
  }
  hiss(out, rate, 2400, 0.8, 0.35, (t) => Math.exp(-t / 0.02), rand);
  return finish(out, rate, 1);
}

/** Applause: hundreds of separate claps, thick at first and thinning out, over a low murmur. `size` 0..1. */
export function applauseSound(rate: number, size: number, rand: Rand = Math.random): Samples {
  const dur = 1.3 + size * 1.5, out: Samples = new Float32Array(Math.floor(rate * dur));
  const claps = Math.floor(90 + size * 260);
  for (let c = 0; c < claps; c++) {
    const at = dur * 0.88 * Math.pow(rand(), 1.5) + 0.02, far = 0.25 + rand() * 0.75;
    const start = Math.floor(at * rate), n = Math.min(out.length - start, Math.floor(rate * 0.03));
    // Each pair of hands has its own hollow.
    const w = (2 * Math.PI * (750 + rand() * 1300)) / rate, die = rate * (0.003 + rand() * 0.004);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      lp += (rand() * 2 - 1 - lp) * 0.55;
      out[start + i]! += (lp * 0.8 + Math.sin(w * i) * 0.35) * Math.exp(-i / die) * far;
    }
  }
  hiss(out, rate, 520, 0.9, 0.16 + size * 0.12, (t) => Math.min(1, t / 0.15) * Math.pow(Math.max(0, 1 - t / dur), 1.6), rand);
  return finish(out, rate, 1);
}

let sound = true, sounds = readSounds();
export function setSound(on: boolean) { sound = on; if (!on) courtside?.mood(QUIET); }
/** Switches between the two sets. Takes effect at once. */
export function setSounds(to: typeof sounds) { sounds = to; courtside?.mood(QUIET); if (echo) echo.gain.value = echoLevel(); if (ctx) unlockAudio(); }

/** Stops everything while the app is in the background, and picks up again. */
export function hushAudio(hidden: boolean) {
  if (!ctx || ctx.state === 'closed') return;
  void (hidden ? ctx.suspend() : ctx.resume()).catch(() => {});
}

const QUIET: Mood = { playing: false, mode: 'point', shots: 0, matchPoint: false, netted: false, x: 0 };
let courtside: Courtside | null = null, loading = false;
/** Fetches the Courtside recordings. Each can be used as soon as it arrives; any that fail are tried again next match. */
async function prepareCourtside() {
  if (loading || !sound || sounds === 'classic') return;
  loading = true;
  const c = ctx!, set = courtside ??= new Courtside(c, output(), stands!, VENUE);
  const queue = clipsFor(VENUE).filter((k) => !set.has(k));
  let missed = 0;
  // A few at a time, so the strokes come first.
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let key = queue.shift(); key; key = queue.shift()) {
      try {
        const r = await fetch(`${import.meta.env.BASE_URL}sounds/${key}.mp3`);
        if (!r.ok) throw new Error(String(r.status));
        set.add(key, await c.decodeAudioData(await r.arrayBuffer()));
      } catch { missed++; }
    }
  }));
  if (missed) console.warn(`${missed} sounds could not be loaded; the Classic hits stand in`);
  loading = false;
}
/** The Courtside set, when it is chosen and sound is on. */
const court = () => (sound && sounds === 'court' ? courtside : null);

/** Everything goes through one bus, with a little of the hall's echo mixed in. */
let bus: GainNode | null = null, stands: GainNode | null = null, echo: GainNode | null = null;
function output(): AudioNode {
  if (bus && bus.context === ctx) return bus;
  const c = ctx!;
  bus = c.createGain(); stands = c.createGain();
  const limit = c.createDynamicsCompressor();
  limit.threshold.value = -8; limit.ratio.value = 6; limit.attack.value = 0.001; limit.release.value = 0.08;
  bus.connect(limit).connect(c.destination);
  stands.connect(limit);
  const n = Math.floor(c.sampleRate * 0.55), ir = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let lp = 0;
    for (let i = Math.floor(c.sampleRate * 0.012); i < n; i++) { lp += (Math.random() * 2 - 1 - lp) * 0.4; d[i] = lp * Math.exp((-6 * i) / n); }
  }
  const hall = c.createConvolver(), wet = echo = c.createGain();
  hall.buffer = ir; wet.gain.value = echoLevel();
  bus.connect(hall).connect(wet).connect(limit);
  return bus;
}

/** Classic always plays in the hall. */
const echoLevel = () => (sounds === 'classic' ? 0.16 : ECHO[VENUE]);

function play(make: (rate: number) => Samples, gain: number, delay = 0) {
  if (!sound || !ctx || ctx.state === 'closed') return;
  const data = make(ctx.sampleRate), buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buf.copyToChannel(data, 0);
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buf; g.gain.value = gain;
  src.connect(g).connect(output());
  src.start(ctx.currentTime + delay);
}

export const sfx = {
  /** A racket hit, `x` metres across the court. Your own shots are full volume; everyone else's sit behind them. */
  hit(shot: ShotKey, strike: Strike, mine: boolean, far = false, x = 0, shots = 0) {
    if (court()?.hit(shot, strike, mine, far, x, shots)) return;
    const pace = SHOTS[shot].pace;
    const loud = (pace === 'smash' ? 0.95 : pace === 'drive' ? 0.6 : 0.42) * (mine ? 1 : 0.45);
    // Other players' shots carry no timing, so they get one steady middle sound.
    play((r) => strikeSound(r, pace, mine ? strike : { q: 0.5, perfect: false, mishit: false }), loud);
    if (pace === 'smash') play((r) => whooshSound(r), loud * 0.22);
  },
  /** Home: an option rolls past, or is picked. */
  tick() { play((r) => strikeSound(r, 'soft', { q: 0.5, perfect: false, mishit: false }), 0.07); },
  tap() { play((r) => strikeSound(r, 'drive', { q: 0, perfect: true, mishit: false }), 0.3); },
  land(x = 0) { if (!court()?.land(x)) play((r) => landSound(r), 0.18); },
  /** Your swing met nothing. */
  miss(x = 0) { if (!court()?.miss(x)) play((r) => whooshSound(r), 0.05); },
  /** Your shoes in a hard stop or turn. `force` 0..1. */
  squeak(force: number, x = 0) { if (!court()?.squeak(force, x)) play((r) => squeakSound(r), 0.05 + 0.07 * force); },
  /** Someone's foot coming down. */
  step(x: number, near: boolean) { court()?.step(x, near); },
  /** A rally that has gone on long enough to clap for. */
  longRally() { if (!court()?.longRally()) this.applause(20); },
  point(rally: number) { if (!court()?.point(rally)) this.applause(rally); },
  over(won: boolean) { court()?.over(won); },
  /** Tells the stands and the venue what is going on. Call it every frame. */
  mood(m: Mood) { court()?.mood(m); },
  applause(rally: number) { const size = Math.min(1, rally / 20); cheers ??= [0.1, 0.45, 1].map((s) => applauseSound(ctx?.sampleRate ?? 44100, s)); play(() => cheers![size < 0.3 ? 0 : size < 0.75 ? 1 : 2]!, 0.16 + size * 0.22); },
};

/** Whether this browser can vibrate at all. Safari on iPhone and iPad can't. */
export const canBuzz = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

export const haptics = { on: true };

export function buzz(ms: number | number[]) {
  if (!haptics.on) return;
  try { navigator.vibrate?.(ms); } catch { /* not allowed here */ }
}
