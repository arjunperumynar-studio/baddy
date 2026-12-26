/**
 * Makes the Courtside sounds: one for each stroke, shoes, the net, the stands and the five venues.
 * Nothing here touches the browser. It takes a second or so in all, so soundWorker.ts runs it off the main thread.
 */
import type { Venue } from '../render/style';

export type Samples = Float32Array<ArrayBuffer>;
type Rand = () => number;
type Env = (t: number) => number;
/** A fixed value, or one that changes with time in seconds. */
type Curve = number | Env;

/** Samples a second. Nothing here reaches above 12 kHz, and it keeps the long loops small. */
export const RATE = 32000;
const TAU = Math.PI * 2;
const blank = (seconds: number): Samples => new Float32Array(Math.floor(seconds * RATE));
const at = (c: Curve, t: number) => (typeof c === 'function' ? c(t) : c);
const between = (rand: Rand, a: number, b: number) => a + rand() * (b - a);
/** Starts almost at once and falls to 1/e in `tau` seconds. */
const decay = (tau: number, attack = 0.0004): Env => (t) => Math.min(1, t / attack) * Math.exp(-t / tau);
/** A half-sine bump `seconds` long. */
const bump = (seconds: number, power = 1): Env => (t) => (t < seconds ? Math.sin((Math.PI * t) / seconds) ** power : 0);

/** Adds noise through a band-pass (a two-pole state-variable filter). */
function hiss(out: Samples, freq: Curve, width: number, gain: number, env: Env, rand: Rand, from = 0) {
  let low = 0, band = 0;
  for (let i = Math.floor(from * RATE); i < out.length; i++) {
    const t = i / RATE - from, f = 2 * Math.sin((Math.PI * Math.min(at(freq, t), RATE / 7)) / RATE);
    const high = rand() * 2 - 1 - low - width * band;
    band += f * high; low += f * band;
    out[i]! += band * gain * env(t);
  }
}
function tone(out: Samples, freq: Curve, gain: number, env: Env, from = 0) {
  let phase = 0;
  for (let i = Math.floor(from * RATE); i < out.length; i++) {
    const t = i / RATE - from;
    phase += (TAU * at(freq, t)) / RATE;
    out[i]! += Math.sin(phase) * gain * env(t);
  }
}
/** Mixes `buf` into `out` from `seconds` on. */
function place(out: Samples, buf: Samples, seconds: number, gain: number) {
  const s = Math.floor(seconds * RATE);
  for (let i = 0; i < buf.length && s + i < out.length; i++) out[s + i]! += buf[i]! * gain;
}
/** Sets the loudest point to 1 and fades the last few milliseconds, so nothing ends on a click. */
function finish(out: Samples, drive = 0): Samples {
  if (drive) for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i]! * drive);
  const tail = Math.min(out.length, Math.floor(RATE * 0.01));
  for (let i = 0; i < tail; i++) out[out.length - 1 - i]! *= i / tail;
  let top = 1e-6;
  for (const v of out) top = Math.max(top, Math.abs(v));
  for (let i = 0; i < out.length; i++) out[i]! /= top;
  return out;
}
/** A bed that can loop: its end is folded over its start, and its average level (not its peak) is set. */
function loop(buf: Samples, level: number, fold = 0.6): Samples {
  const n = Math.floor(fold * RATE), out: Samples = buf.slice(0, buf.length - n);
  for (let i = 0; i < n; i++) { const u = i / n; out[i] = out[i]! * Math.sqrt(u) + buf[out.length + i]! * Math.sqrt(1 - u); }
  let sum = 0;
  for (const v of out) sum += v * v;
  const k = level / Math.sqrt(sum / out.length || 1);
  for (let i = 0; i < out.length; i++) out[i]! *= k;
  return out;
}

// ------------------------------------------------------------------ strokes
interface Stroke {
  seconds: number;
  /** Pitch, level and time to die away of each way the strings shake. They are unrelated, so it is a knock and not a note. */
  knocks: [number, number, number][];
  click: number;
  /** The brush of air and feathers: pitch, level, time to die away. */
  air: [number, number, number];
  drive: number;
}
const STROKES = {
  smash: { seconds: 0.22, knocks: [[360, 0.8, 0.017], [930, 1, 0.011], [1720, 0.7, 0.008], [2900, 0.4, 0.004]], click: 2.1, air: [2300, 0.5, 0.03], drive: 2.4 },
  clear: { seconds: 0.17, knocks: [[470, 0.9, 0.015], [1010, 0.9, 0.011], [1900, 0.4, 0.007]], click: 1.1, air: [2600, 0.22, 0.016], drive: 1.3 },
  lift: { seconds: 0.15, knocks: [[590, 0.8, 0.012], [1180, 0.8, 0.009], [2050, 0.3, 0.006]], click: 0.8, air: [3000, 0.2, 0.014], drive: 1.1 },
  drive: { seconds: 0.12, knocks: [[780, 0.7, 0.008], [1490, 1, 0.007], [2600, 0.5, 0.004]], click: 1.5, air: [3600, 0.25, 0.01], drive: 1.6 },
  serve: { seconds: 0.1, knocks: [[820, 0.8, 0.007], [1560, 0.5, 0.005]], click: 0.6, air: [3400, 0.2, 0.012], drive: 1 },
  drop: { seconds: 0.16, knocks: [[640, 0.55, 0.008], [1250, 0.35, 0.006]], click: 0.35, air: [3700, 0.5, 0.026], drive: 1 },
  net: { seconds: 0.07, knocks: [[980, 0.8, 0.005], [1830, 0.4, 0.003]], click: 0.45, air: [4000, 0.12, 0.009], drive: 1 },
} satisfies Record<string, Stroke>;
export type StrokeSound = keyof typeof STROKES;
export const STROKE_SOUNDS = Object.keys(STROKES) as StrokeSound[];
/** How well it was struck: the better the timing, the higher and crisper the knock. */
export const TOUCHES = { loose: [0.92, 0.6], clean: [1, 1], perfect: [1.08, 1.4] } as const;
export type Touch = keyof typeof TOUCHES;

export function strokeSound(kind: StrokeSound, touch: Touch, rand: Rand = Math.random): Samples {
  const s: Stroke = STROKES[kind], [pitch, crisp] = TOUCHES[touch];
  const out = blank(s.seconds), k = pitch * between(rand, 0.975, 1.025);
  // The strings are stretched at first, so the pitch starts high and settles at once.
  for (const [f, g, die] of s.knocks) tone(out, (t) => f * k * (1 + 0.15 * Math.exp(-t / 0.003)), g * between(rand, 0.85, 1.1), decay(die));
  hiss(out, touch === 'perfect' ? 5000 : 3800, 0.9, s.click * crisp, decay(0.002, 0.0002), rand);
  hiss(out, s.air[0], 0.8, s.air[1], decay(s.air[2], kind === 'drop' ? 0.005 : 0.001), rand);
  return finish(out, s.drive);
}
/** Off the frame: a hollow clack and a rattle, and no strings. */
function mishit(rand: Rand) {
  const out = blank(0.16);
  for (const from of [0, 0.019, 0.034]) {
    for (const [f, g, die] of [[430, 1, 0.01], [1130, 0.8, 0.008], [2750, 0.35, 0.004]] as const) tone(out, f * between(rand, 0.97, 1.03), g * (from ? 0.4 : 1), decay(die), from);
  }
  hiss(out, 1700, 0.8, 0.5, decay(0.004), rand);
  return finish(out);
}
/** Feathers in the air after a smash: a fast flutter that slows as the shuttle does. */
function flight(rand: Rand) {
  const out = blank(0.45);
  let p = 0;
  hiss(out, (t) => 2600 * Math.exp(-t / 0.3) + 700, 0.6, 1, (t) => {
    p += (TAU * (75 * Math.exp(-t / 0.25) + 22)) / RATE;
    return Math.min(1, t / 0.02) * Math.exp(-t / 0.16) * (0.6 + 0.4 * Math.sin(p));
  }, rand);
  return finish(out);
}
/** Cork on the mat, one small bounce, feathers settling. */
function land(rand: Rand) {
  const out = blank(0.34);
  tone(out, 610, 0.8, decay(0.007)); hiss(out, 2600, 0.9, 0.5, decay(0.004), rand);
  tone(out, 690, 0.3, decay(0.006), 0.11); hiss(out, 4000, 0.8, 0.2, decay(0.03, 0.006), rand, 0.115);
  tone(out, 720, 0.12, decay(0.005), 0.19);
  return finish(out);
}
/** Into the net: a soft slap, then the mesh shivering. */
function net(rand: Rand) {
  const out = blank(0.4);
  hiss(out, 900, 0.7, 1, decay(0.02, 0.002), rand);
  tone(out, 240, 0.35, decay(0.03, 0.002));
  hiss(out, 2100, 0.7, 0.45, (t) => Math.exp(-t / 0.1) * (0.5 + 0.5 * Math.sin(TAU * 31 * t)), rand, 0.02);
  return finish(out);
}

// ------------------------------------------------------------------ shoes
function step(rand: Rand) {
  const out = blank(0.12), f = between(rand, 135, 170);
  tone(out, (t) => f + 90 * Math.exp(-t / 0.008), 0.8, decay(between(rand, 0.013, 0.021), 0.001));
  hiss(out, 1100, 0.7, 0.5, decay(0.012, 0.001), rand);
  hiss(out, 3200, 0.8, 0.12, decay(0.025, 0.006), rand, 0.01);
  return finish(out);
}
function squeak(rand: Rand) {
  const out = blank(between(rand, 0.06, 0.12)), f = between(rand, 1450, 2100), bend = between(rand, -0.12, 0.2);
  let phase = 0, drift = 0;
  for (let i = 0; i < out.length; i++) {
    const u = i / out.length;
    drift += (rand() * 2 - 1 - drift) * 0.04;
    phase += (TAU * f * (1 + bend * u + drift * 0.12)) / RATE;
    out[i] = (Math.sin(phase) + 0.4 * Math.sin(2 * phase) + 0.2 * Math.sin(3 * phase)) * Math.sin(Math.PI * Math.sqrt(u)) * (0.7 + 0.3 * Math.sin((TAU * 120 * i) / RATE));
  }
  hiss(out, 2500, 0.8, 0.4, decay(0.03, 0.003), rand);
  return finish(out);
}

// ------------------------------------------------------------------ people
interface Throats {
  n: number;
  /** Everyone starts within this many seconds of the first. */
  late: number;
  breath: number;
  /** What they all sing, over 0..1 of its length. Left out, each chatters on their own. */
  shout?: { pitch: Env; vowel: (u: number) => [number, number]; env: Env };
}
/** Many voices at once, each a buzz and some breath through the two resonances that make a vowel. */
function voices(seconds: number, { n, late, breath, shout }: Throats, rand: Rand): Samples {
  const out = blank(seconds);
  const r1 = Math.exp((-Math.PI * 90) / RATE), r2 = Math.exp((-Math.PI * 130) / RATE);
  for (let v = 0; v < n; v++) {
    const start = Math.floor(rand() * late * RATE), len = out.length - start;
    const f0 = rand() < 0.5 ? between(rand, 105, 170) : between(rand, 190, 300), size = between(rand, 0.9, 1.15), far = between(rand, 0.3, 1), wobble = between(rand, 4, 7);
    let phase = rand(), buzz = 0, a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0;
    let vowel: [number, number] = [500, 1500], level = 0, goal = 1, lift = 1, next = 0, freq = f0, env = 1;
    for (let i = 0; i < len; i++) {
      if (!shout && i >= next) {
        // The next syllable, or a breath between words.
        next = i + Math.floor(between(rand, 0.09, 0.26) * RATE);
        goal = rand() < 0.3 ? 0 : between(rand, 0.4, 1); lift = between(rand, 0.88, 1.15);
        vowel = [between(rand, 320, 750), between(rand, 900, 2100)];
      }
      if (i % 64 === 0) {
        const u = i / len;
        if (shout) { vowel = shout.vowel(u); lift = shout.pitch(u); env = shout.env(u); }
        c1 = 2 * r1 * Math.cos((TAU * vowel[0] * size) / RATE); c2 = 2 * r2 * Math.cos((TAU * vowel[1] * size) / RATE);
        freq = f0 * lift * (1 + 0.012 * Math.sin((TAU * wobble * i) / RATE));
      }
      level += (goal - level) * 0.0012;
      phase += freq / RATE;
      if (phase >= 1) phase -= 1;
      buzz += ((phase < 0.4 ? Math.sin((Math.PI * phase) / 0.4) : 0) + (rand() * 2 - 1) * breath - 0.25 - buzz) * 0.5;
      const a = buzz + c1 * a1 - r1 * r1 * a2; a2 = a1; a1 = a;
      const b = buzz + c2 * b1 - r2 * r2 * b2; b2 = b1; b1 = b;
      out[start + i]! += (a * 0.03 + b * 0.035) * level * far * env;
    }
  }
  // Take out the rumble the buzz leaves behind.
  let low = 0;
  for (let i = 0; i < out.length; i++) { low += (out[i]! - low) * 0.03; out[i]! -= low; }
  return out;
}
function claps(seconds: number, n: number, rand: Rand): Samples {
  const out = blank(seconds);
  for (let c = 0; c < n; c++) {
    // Thick at first and thinning out. Each pair of hands has its own hollow.
    const s = Math.floor((0.03 + seconds * 0.9 * rand() ** 1.4) * RATE), far = between(rand, 0.2, 1);
    const w = (TAU * between(rand, 750, 1900)) / RATE, die = RATE * between(rand, 0.003, 0.007);
    let low = 0;
    for (let i = 0; i < RATE * 0.03 && s + i < out.length; i++) {
      low += (rand() * 2 - 1 - low) * 0.6;
      out[s + i]! += (low + Math.sin(w * i) * 0.3) * Math.exp(-i / die) * far;
    }
  }
  return finish(out);
}
const swell = (u: number, rise: number, fall: number) => Math.min(1, u / rise) * Math.min(1, (1 - u) / fall);
const cheering = (seconds: number, n: number, rand: Rand) => finish(voices(seconds, { n, late: 0.4, breath: 0.4, shout: {
  pitch: (u) => 1.35 + 0.35 * Math.sin(Math.PI * Math.min(1, u * 1.8)) - 0.25 * u,
  vowel: (u) => [620 + 120 * Math.sin(u * 5), 1350 + 350 * Math.sin(u * 7)],
  env: (u) => swell(u, 0.06, 0.8),
} }, rand));
const gasp = (rand: Rand) => finish(voices(1.2, { n: 26, late: 0.14, breath: 0.35, shout: {
  pitch: (u) => 1.05 + 0.35 * Math.sin(Math.PI * Math.min(1, u * 1.3)),
  vowel: (u) => [330 + 90 * u, 820],
  env: (u) => swell(u, 0.18, 0.6),
} }, rand));
function warm(rand: Rand) {
  const out = claps(2.4, 300, rand);
  place(out, cheering(2.2, 16, rand), 0.05, 0.45);
  return finish(out);
}
function roar(rand: Rand) {
  const out = cheering(3.4, 48, rand);
  place(out, claps(3.4, 620, rand), 0, 0.75);
  // Someone at the back whistles.
  tone(out, (t) => 1900 + 700 * Math.sin(Math.min(Math.PI, t * 7)), 0.07, bump(0.45), 0.7);
  return finish(out);
}

// ------------------------------------------------------------------ Rush
function riser(rand: Rand) {
  const s = 1.1, out = blank(s);
  hiss(out, (t) => 500 + 2800 * (t / s) ** 2, 0.35, 0.6, (t) => (t / s) ** 2, rand);
  tone(out, (t) => 300 + 600 * (t / s) ** 2, 0.25, (t) => (t / s) ** 2);
  return finish(out);
}
function boom(rand: Rand) {
  const out = blank(0.42);
  tone(out, (t) => 70 + 330 * Math.exp(-t / 0.05), 0.9, decay(0.09, 0.001));
  hiss(out, (t) => 600 + 3600 * Math.exp(-t / 0.07), 0.6, 0.9, decay(0.07, 0.001), rand);
  return finish(out, 1.6);
}

// ------------------------------------------------------------------ venues: eight-second beds
const BED = 8.6;
const always: Env = () => 1;
const PLACES: Record<Venue, (rand: Rand) => Samples> = {
  /** A quiet hum, and the practice courts next door. */
  hall(rand) {
    const out = blank(BED);
    hiss(out, 170, 0.7, 0.03, always, rand);
    for (const t of [1.1, 2.0, 3.3, 4.1, 5.6, 6.4, 7.3]) {
      const far = strokeSound(rand() < 0.5 ? 'clear' : 'lift', 'clean', rand);
      place(out, far, t, 0.09); place(out, far, t + 0.06, 0.04); place(out, far, t + 0.13, 0.025);
    }
    for (const t of [2.6, 5.0, 6.9]) { const s = squeak(rand); place(out, s, t, 0.05); place(out, s, t + 0.07, 0.025); }
    return loop(out, 0.006);
  },
  /** Birds up in the glass and a trickle of water. */
  glasshouse(rand) {
    const out = blank(BED);
    hiss(out, 1500, 0.9, 0.06, (t) => 0.7 + 0.3 * Math.sin(t * 9) * Math.sin(t * 2.3), rand);
    hiss(out, 260, 0.8, 0.1, always, rand);
    for (const [t0, f] of [[0.7, 3300], [2.4, 4100], [2.75, 4100], [4.6, 2900], [6.2, 3600], [6.5, 3700], [7.4, 3300]] as const) {
      for (let k = 0; k < 4; k++) tone(out, (t) => f * (1 + 0.16 * Math.sin(t * 70 + k)), 0.05, bump(0.07), t0 + k * 0.1);
    }
    for (let k = 0; k < 26; k++) tone(out, (t) => 700 + 10800 * t + k * 14, 0.025, decay(0.018, 0.002), rand() * 8.4);
    return loop(out, 0.012);
  },
  /** Crickets and a wind chime. */
  lantern(rand) {
    const out = blank(BED);
    hiss(out, 220, 0.8, 0.12, always, rand);
    tone(out, 4300, 0.035, (t) => (t % 0.9 < 0.42 ? Math.max(0, Math.sin(TAU * 17 * t)) ** 2 : 0));
    tone(out, 3850, 0.022, (t) => ((t + 0.4) % 1.3 < 0.5 ? Math.max(0, Math.sin(TAU * 14 * t)) ** 2 : 0));
    for (const [t, f] of [[1.2, 587], [1.5, 784], [4.4, 698], [4.62, 523], [5.1, 784], [7.2, 587]] as const) {
      tone(out, f, 0.05, decay(0.35, 0.002), t); tone(out, f * 2.76, 0.025, decay(0.12, 0.002), t);
    }
    return loop(out, 0.011);
  },
  /** The city below: a wash of traffic and a horn now and then. */
  rooftop(rand) {
    const out = blank(BED);
    hiss(out, 190, 0.6, 0.4, (t) => 0.75 + 0.25 * Math.sin((TAU * t) / 4), rand);
    hiss(out, (t) => 500 + 220 * Math.sin((TAU * t) / 8), 0.7, 0.09, (t) => 0.5 + 0.5 * Math.sin((TAU * t) / 8), rand);
    for (const [t0, d] of [[2.2, 0.22], [2.55, 0.4], [6.5, 0.3]] as const) for (const f of [392, 494]) {
      tone(out, f, 0.022, (t) => (t < d ? Math.min(1, t / 0.03, (d - t) / 0.05) : 0), t0);
    }
    return loop(out, 0.016);
  },
  /** Waves every four seconds, and gulls. */
  seaside(rand) {
    const out = blank(BED), wave = (t: number) => Math.sin((Math.PI * (t % 4)) / 4);
    hiss(out, (t) => 420 + 500 * wave(t) ** 2, 0.9, 0.34, (t) => 0.22 + 0.78 * wave(t) ** 3, rand);
    hiss(out, 3000, 0.9, 0.05, (t) => wave(t + 3.2) ** 4, rand);
    for (const [t0, k] of [[1.6, 1], [2.0, 0.95], [2.36, 0.9], [6.0, 1.08]] as const) for (const h of [1, 2, 3]) {
      tone(out, (t) => h * k * (900 + 450 * Math.sin((Math.PI * Math.min(t, 0.3)) / 0.3)), 0.04 / h, bump(0.3), t0);
    }
    return loop(out, 0.022);
  },
};

/** Takes of a sound that repeats, so no two in a row are the same. */
export const TAKES = 3;
export const strokeKey = (kind: StrokeSound, touch: Touch, take: number) => `${kind}-${touch}-${take}`;

/** Every sound a match at `venue` needs, soonest needed first. */
export function recipes(venue: Venue): [string, (rand: Rand) => Samples][] {
  const list: [string, (rand: Rand) => Samples][] = [];
  for (const touch of ['clean', 'perfect', 'loose'] as const) for (const kind of STROKE_SOUNDS) for (let i = 0; i < TAKES; i++) {
    list.push([strokeKey(kind, touch, i), (r) => strokeSound(kind, touch, r)]);
  }
  for (let i = 0; i < TAKES; i++) list.push([`step-${i}`, step], [`squeak-${i}`, squeak]);
  list.push(['mishit', mishit], ['land', land], ['net', net], ['flight', flight], ['place', PLACES[venue]],
    ['murmur', (r) => loop(voices(6.6, { n: 22, late: 0.01, breath: 0.12 }, r), 0.022)],
    ['polite', (r) => claps(1.5, 120, r)], ['warm', warm], ['gasp', gasp], ['roar', roar],
    ['clap', (r) => claps(0.12, 26, r)], ['riser', riser], ['boom', boom]);
  return list;
}
