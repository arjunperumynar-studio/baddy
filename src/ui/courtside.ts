/**
 * The Courtside sounds: real recordings of badminton, shoes, crowds and places. Each stroke has its own,
 * placed left or right where it was struck. The stands chat, hush as a rally grows, gasp, cheer and shout
 * in no language at all, and the venue is around it all. scripts/cut-sounds.py cuts the clips.
 */
import type { Venue } from '../render/style';
import type { ShotKey } from '../sim/shots';
import type { Strike } from './audio';
import { CLIPS, LOOPS, LOOP_SPARE } from './clips';

export type StrokeSound = 'smash' | 'clear' | 'lift' | 'drive' | 'drop' | 'net' | 'serve';
const SOUND_OF: Record<ShotKey, StrokeSound> = {
  smash: 'smash', jumpSmash: 'smash', netKill: 'smash', clear: 'clear', lift: 'lift', dive: 'lift', serveLong: 'lift',
  drive: 'drive', drop: 'drop', net: 'net', block: 'net', serveShort: 'serve',
};
export const strokeFor = (shot: ShotKey) => SOUND_OF[shot];
/** The better the timing, the crisper the hit. */
export type Touch = 'loose' | 'clean' | 'perfect';
export const touchFor = ({ q, perfect }: Strike): Touch => (perfect ? 'perfect' : q < 0.5 ? 'clean' : 'loose');
const LOUD: Record<StrokeSound, number> = { smash: 1.2, clear: 0.78, lift: 0.54, drive: 0.8, serve: 0.38, drop: 0.19, net: 0.12 };
/** How much of the hall rings after a hit. Under a roof a little makes a smash sound big; in the open air there is little. */
const RING: Record<Venue, number> = { hall: 0.5, glasshouse: 0.42, lantern: 0.25, rooftop: 0.2, seaside: 0.2 };
/** The hall answers higher and more briefly, the faster the stroke, or its ring would pull the pitch back down. */
const RING_RATE: Record<StrokeSound, number> = { smash: 1.8, drive: 2, clear: 1.5, lift: 1.4, serve: 1.4, drop: 1.4, net: 1.4 };
const PLACE_LOUD: Record<Venue, number> = { hall: 0.22, glasshouse: 0.3, lantern: 0.28, rooftop: 0.35, seaside: 0.5 };
const MURMUR_LOUD = 0.4;

/** How much the stands chat, 0..1: freely between points, then quieter with every shot until they hold their breath. */
export const chatter = (rallying: boolean, shots: number) => (rallying ? Math.max(0.08, 0.6 * Math.exp(-shots / 6)) : 1);
/** What a point earns from the stands, and how many people can be heard above it. */
export const applauseFor = (shots: number) => (shots < 6 ? 'polite' : shots < 14 ? 'warm' : 'roar');
const HEARD = { polite: 2, warm: 4, roar: 6 };

/** What the match is doing now, told to the sounds every frame. */
export interface Mood {
  /** False when paused or out of a match: everything lasting goes quiet. */
  playing: boolean;
  mode: 'serve' | 'rally' | 'point' | 'over';
  shots: number;
  matchPoint: boolean;
  /** The shuttle has touched the net. */
  netted: boolean;
  /** Where the shuttle is across the court, metres from the middle. */
  x: number;
}

/** Echo of each venue, on top of what is in the recordings: a hall rings, the open air doesn't. */
export const ECHO: Record<Venue, number> = { hall: 0.12, glasshouse: 0.1, lantern: 0.04, rooftop: 0.03, seaside: 0.02 };
const pan = (x: number) => Math.max(-0.6, Math.min(0.6, x / 5));
const between = (a: number, b: number) => a + Math.random() * (b - a);

/** The clips a match at `venue` uses, strokes first since they are needed first. */
export function clipsFor(venue: Venue): string[] {
  const late = /^(murmur|place|roar|warm|polite|gasp|clapin|cheer|shout)/;
  return CLIPS.filter((k) => !k.startsWith('place-') || k === `place-${venue}`).sort((a, b) => Number(late.test(a)) - Number(late.test(b)));
}

interface PlayOptions { x?: number; delay?: number; to?: AudioNode; rate?: number; touch?: Touch }

export class Courtside {
  private bank = new Map<string, { buffer: AudioBuffer; from: number }>();
  /** The takes of each sound that have arrived, and the one last played. */
  private takes = new Map<string, { keys: string[]; last: string }>();
  private beds: { murmur: boolean; gain: GainNode; level: number }[] = [];
  private was: Mood = { playing: false, mode: 'point', shots: 0, matchPoint: false, netted: false, x: 0 };
  /** The slow claps before match point, so the serve can cut them off. */
  private clapping: GainNode | null = null;
  private lastSmash = false;
  private gaspAt = -99;
  /** When someone in the stands next calls out. */
  private callAt = 0;

  /** `court` has the venue's echo on it; `stands` hasn't. */
  constructor(private ctx: AudioContext, private court: AudioNode, private stands: AudioNode, private venue: Venue) {}

  has(key: string) { return this.bank.has(key); }

  add(key: string, buffer: AudioBuffer) {
    if (this.has(key)) return;
    // Some browsers leave an MP3's opening silence in, which would make every hit late.
    const d = buffer.getChannelData(0);
    let from = 0;
    while (from < d.length && from < buffer.sampleRate * 0.08 && Math.abs(d[from]!) < 0.02) from++;
    this.bank.set(key, { buffer, from: from / buffer.sampleRate });
    const kind = key.replace(/-\d+$/, ''), set = this.takes.get(kind);
    if (set) set.keys.push(key); else this.takes.set(kind, { keys: [key], last: '' });
    const seconds = LOOPS[key];
    if (!seconds) return;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = buffer; src.loop = true; src.loopStart = LOOP_SPARE; src.loopEnd = LOOP_SPARE + seconds;
    gain.gain.value = 0;
    src.connect(gain).connect(this.stands);
    src.start(0, LOOP_SPARE);
    this.beds.push({ murmur: key === 'murmur', gain, level: 0 });
    this.settle(this.was);
  }

  /** Plays a take of a sound, never the same one twice running. False if none has arrived. `x` is metres across the court. */
  private play(kind: string, loud: number, { x = 0, delay = 0, to = this.court, rate = 1, touch = 'clean' }: PlayOptions = {}): boolean {
    const set = this.takes.get(kind);
    if (!set) return false;
    const fresh = set.keys.filter((k) => k !== set.last);
    const key = set.last = fresh[Math.floor(Math.random() * fresh.length)] ?? set.keys[0]!;
    const { buffer, from } = this.bank.get(key)!;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = buffer; src.playbackRate.value = rate; gain.gain.value = loud;
    let end: AudioNode = src.connect(gain);
    if (touch !== 'clean') {
      const tone = this.ctx.createBiquadFilter();
      if (touch === 'perfect') { tone.type = 'highshelf'; tone.frequency.value = 2500; tone.gain.value = 4; } else { tone.type = 'highshelf'; tone.frequency.value = 3000; tone.gain.value = -4; }
      end = end.connect(tone);
    }
    if (x && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = pan(x); end = end.connect(p); }
    end.connect(to);
    src.start(this.ctx.currentTime + delay, from);
    return true;
  }

  /** Single voices from the stands, over `spread` seconds. Speeding each up or down makes a few people sound like many. */
  private call(people: number, loud: number, spread = 0) {
    for (let i = 0; i < people; i++) {
      const shout = Math.random() < 0.5;
      this.play(shout ? 'shout' : 'cheer', loud * between(0.6, 1), { x: between(-3, 3), delay: between(0.05, 0.1 + spread), rate: shout ? between(1, 1.3) : between(0.92, 1.12) });
    }
  }

  /** False if the stroke hasn't arrived yet, so the caller can use the simpler sound. `far` is the other side of the net. */
  hit(shot: ShotKey, strike: Strike, mine: boolean, far: boolean, x: number, shots: number): boolean {
    const kind = strokeFor(shot), smash = kind === 'smash', loud = LOUD[kind] * (mine ? 1 : far ? 0.5 : 0.65);
    // Off-time hits are slacker strings, a little lower; a Perfect one is the tightest.
    const rate = between(0.97, 1.03) * (mine ? { loose: 0.9, clean: 1, perfect: kind === 'smash' || kind === 'clear' ? 1.1 : 1.06 }[touchFor(strike)] : 1);
    // Only your own shots carry a timing to hear.
    const played = mine && strike.mishit ? this.play('mishit', 0.5, { x, rate }) : this.play(kind, loud, { x, rate, touch: mine ? touchFor(strike) : 'clean' });
    if (!played) return false;
    // From the far side you hear more of the hall and less of the racket.
    const ring = loud * RING[this.venue] * (far ? 1.3 : 1), fast = smash || kind === 'drive';
    this.play('ring', ring * (fast ? 1.4 : 1), { x: x / 2, rate: rate * RING_RATE[kind] });
    // The fastest shots come back off the far wall too, from the other side and a little duller.
    if (fast) this.play('ring', ring * 0.4, { x: -x / 2, delay: 0.11, rate: rate * RING_RATE[kind] * 0.85 });
    if (smash) this.play('swing', 0.3 * (mine ? 1 : 0.5), { x });
    if (mine && strike.perfect && Math.random() < 0.35) this.call(1, 0.3, 0.2);
    // Getting a smash back draws a gasp, but not every time in a fast exchange.
    const now = this.ctx.currentTime;
    if (this.lastSmash && shots >= 4 && now - this.gaspAt > 6) { this.gaspAt = now; this.play('gasp', 0.4, { to: this.stands, delay: 0.06 }); }
    this.lastSmash = smash;
    return true;
  }
  land(x: number) { this.lastSmash = false; return this.play('land', 0.16, { x, rate: between(1.05, 1.2) }); }
  /** The racket through thin air: the faintest wisp. */
  miss(x: number) { return this.play('swing', 0.12, { x, rate: between(1.15, 1.3) }); }
  step(x: number, near: boolean) { this.play('step', near ? 0.4 : 0.16, { x, rate: between(0.93, 1.07) }); }
  squeak(force: number, x: number) { return this.play('squeak', 0.15 + 0.2 * force, { x, rate: between(0.94, 1.06) }); }
  point(shots: number) {
    const kind = applauseFor(shots);
    this.call(HEARD[kind], kind === 'polite' ? 0.3 : 0.45, 1.4);
    return this.play(kind, { polite: 0.35, warm: 0.6, roar: 0.8 }[kind], { to: this.stands, delay: 0.05 });
  }
  /** A long rally, still going. */
  longRally() { this.call(2, 0.35, 0.8); return this.play('polite', 0.3, { to: this.stands }); }
  over(won: boolean) { if (won) this.call(6, 0.5, 2.5); this.play(won ? 'roar' : 'warm', won ? 0.85 : 0.45, { to: this.stands }); }

  mood(m: Mood) {
    const was = this.was, now = this.ctx.currentTime;
    this.was = { ...m };
    if (m.playing && m.netted && !was.netted) this.play('cord', 0.42, { x: m.x });
    const waiting = m.playing && m.mode === 'serve' && m.matchPoint;
    if (waiting && !this.clapping) {
      this.clapping = this.ctx.createGain();
      this.clapping.connect(this.stands);
      this.play('clapin', 0.5, { to: this.clapping, delay: 0.3 });
    }
    if (!waiting && this.clapping) { this.clapping.gain.setTargetAtTime(0, now, 0.15); this.clapping = null; }
    // Now and then someone calls out: between points, or urging on a rally that is getting long.
    if (m.playing && now > this.callAt) {
      if (this.callAt && (m.mode !== 'rally' || m.shots >= 6)) this.call(1, 0.22);
      this.callAt = now + between(3, 7);
    }
    if (m.playing !== was.playing || m.mode !== was.mode || m.shots !== was.shots) this.settle(m);
  }
  /** Moves the chatter and the venue to where the match wants them. */
  private settle(m: Mood) {
    for (const bed of this.beds) {
      const level = !m.playing ? 0 : bed.murmur ? MURMUR_LOUD * chatter(m.mode === 'rally', m.shots) : PLACE_LOUD[this.venue];
      if (level === bed.level) continue;
      bed.level = level;
      bed.gain.gain.setTargetAtTime(level, this.ctx.currentTime, m.playing ? 0.5 : 0.08);
    }
  }
}
