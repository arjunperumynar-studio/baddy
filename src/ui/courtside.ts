/**
 * The Courtside sounds: each stroke has its own, placed left or right where it was struck; everyone's
 * shoes; stands that chat, hush as a rally grows, gasp and cheer; and the venue around it all.
 * soundMaker.ts makes them. This plays them.
 */
import type { Venue } from '../render/style';
import type { ShotKey } from '../sim/shots';
import type { Strike } from './audio';
import { RATE, TAKES, strokeKey, type Samples, type StrokeSound, type Touch } from './soundMaker';

const SOUND_OF: Record<ShotKey, StrokeSound> = {
  smash: 'smash', jumpSmash: 'smash', netKill: 'smash', clear: 'clear', lift: 'lift', dive: 'lift', serveLong: 'lift',
  drive: 'drive', drop: 'drop', net: 'net', block: 'net', serveShort: 'serve',
};
export const strokeFor = (shot: ShotKey) => SOUND_OF[shot];
export const touchFor = ({ q, perfect }: Strike): Touch => (perfect ? 'perfect' : q < 0.5 ? 'clean' : 'loose');
const LOUD: Record<StrokeSound, number> = { smash: 0.95, clear: 0.62, lift: 0.5, drive: 0.62, serve: 0.34, drop: 0.34, net: 0.26 };

/** How much the stands chat, 0..1: freely between points, then quieter with every shot until they hold their breath. */
export const chatter = (rallying: boolean, shots: number) => (rallying ? Math.max(0.08, 0.6 * Math.exp(-shots / 6)) : 1);
/** What a point earns from the stands. */
export const applauseFor = (shots: number) => (shots < 6 ? 'polite' : shots < 14 ? 'warm' : 'roar');

/** What the match is doing now, told to the sounds every frame. */
export interface Mood {
  /** False when paused or out of a match: everything lasting goes quiet. */
  playing: boolean;
  mode: 'serve' | 'rally' | 'point' | 'over';
  shots: number;
  matchPoint: boolean;
  rushReady: boolean;
  /** The shuttle has touched the net. */
  netted: boolean;
  /** Where the shuttle is across the court, metres from the middle. */
  x: number;
}

/** Echo of each venue: a hall rings, the open air doesn't. */
export const ECHO: Record<Venue, number> = { hall: 0.2, glasshouse: 0.14, lantern: 0.06, rooftop: 0.04, seaside: 0.03 };
const pan = (x: number) => Math.max(-0.6, Math.min(0.6, x / 5));

export class Courtside {
  private bank = new Map<string, AudioBuffer>();
  private beds: { key: string; gain: GainNode; level: number }[] = [];
  private take = 0;
  private was: Mood = { playing: false, mode: 'point', shots: 0, matchPoint: false, rushReady: false, netted: false, x: 0 };
  /** The slow claps before match point, so the serve can cut them off. */
  private clapping: GainNode | null = null;
  private lastSmash = false;
  private gaspAt = -99;

  /** `court` has the venue's echo on it; `stands` hasn't. */
  constructor(private ctx: AudioContext, private court: AudioNode, private stands: AudioNode) {}

  add(key: string, data: Samples) {
    const b = this.ctx.createBuffer(1, data.length, RATE);
    b.copyToChannel(data, 0);
    this.bank.set(key, b);
    if (key !== 'murmur' && key !== 'place') return;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = b; src.loop = true; gain.gain.value = 0;
    src.connect(gain).connect(this.stands);
    src.start();
    this.beds.push({ key, gain, level: 0 });
    this.settle(this.was);
  }

  /** Plays a sound if it has been made. `x` is metres across the court. */
  private play(key: string, gain: number, { x = 0, delay = 0, to = this.court }: { x?: number; delay?: number; to?: AudioNode } = {}): boolean {
    const buffer = this.bank.get(key);
    if (!buffer) return false;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = buffer; g.gain.value = gain;
    src.connect(g);
    if (x && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = pan(x); g.connect(p).connect(to); } else g.connect(to);
    src.start(this.ctx.currentTime + delay);
    return true;
  }

  /** False if the stroke isn't made yet, so the caller can use the simpler sound. `far` is the other side of the net. */
  hit(shot: ShotKey, strike: Strike, mine: boolean, far: boolean, x: number, shots: number): boolean {
    const kind = strokeFor(shot), smash = kind === 'smash';
    const loud = LOUD[kind] * (mine ? 1 : far ? 0.5 : 0.65);
    // Only your own shots carry a timing to hear.
    const key = mine && strike.mishit ? 'mishit' : strokeKey(kind, mine ? touchFor(strike) : 'clean', this.take++ % TAKES);
    if (!this.play(key, mine && strike.mishit ? 0.5 : loud, { x })) return false;
    if (smash) this.play('flight', 0.2 * (mine ? 1 : 0.7), { x, delay: 0.03 });
    // Getting a smash back draws a gasp, but not every time in a fast exchange.
    const now = this.ctx.currentTime;
    if (this.lastSmash && shots >= 4 && now - this.gaspAt > 6) { this.gaspAt = now; this.play('gasp', 0.2, { to: this.stands, delay: 0.06 }); }
    this.lastSmash = smash;
    return true;
  }
  boom() { this.play('boom', 0.4); }
  land(x: number) { this.lastSmash = false; return this.play('land', 0.32, { x }); }
  step(x: number, near: boolean) { this.play(`step-${this.take++ % TAKES}`, near ? 0.12 : 0.05, { x }); }
  squeak(force: number, x: number) { return this.play(`squeak-${this.take++ % TAKES}`, 0.05 + 0.07 * force, { x }); }
  point(shots: number) {
    const kind = applauseFor(shots);
    return this.play(kind, { polite: 0.16, warm: 0.28, roar: 0.5 }[kind], { to: this.stands, delay: 0.05 });
  }
  /** A long rally, still going. */
  murmurOn() { return this.play('polite', 0.14, { to: this.stands }); }
  over(won: boolean) { this.play(won ? 'roar' : 'warm', won ? 0.55 : 0.24, { to: this.stands }); }

  mood(m: Mood) {
    const was = this.was;
    this.was = { ...m };
    if (m.playing && m.netted && !was.netted) this.play('net', 0.42, { x: m.x });
    if (m.playing && m.rushReady && !was.rushReady) this.play('riser', 0.16);
    const waiting = m.playing && m.mode === 'serve' && m.matchPoint;
    if (waiting && !this.clapping) this.clapIn();
    if (!waiting && this.clapping) { this.clapping.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06); this.clapping = null; }
    if (m.playing !== was.playing || m.mode !== was.mode || m.shots !== was.shots) this.settle(m);
  }
  /** Moves the chatter and the venue to where the match wants them. */
  private settle(m: Mood) {
    for (const bed of this.beds) {
      const level = !m.playing ? 0 : bed.key === 'place' ? 1 : chatter(m.mode === 'rally', m.shots);
      if (level === bed.level) continue;
      bed.level = level;
      bed.gain.gain.setTargetAtTime(level, this.ctx.currentTime, m.playing ? 0.5 : 0.08);
    }
  }
  /** Slow claps that quicken, until the serve. */
  private clapIn() {
    const gate = this.clapping = this.ctx.createGain();
    gate.connect(this.stands);
    for (let i = 0, t = 0.3; i < 16; i++) { this.play('clap', 0.18 + i * 0.012, { to: gate, delay: t }); t += 0.1 + 0.5 * 0.9 ** i; }
  }
}
