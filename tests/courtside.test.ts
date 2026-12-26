import { describe, expect, it } from 'vitest';
import { VENUES } from '../src/render/style';
import { Game } from '../src/sim/game';
import { SHOTS, type ShotKey } from '../src/sim/shots';
import { applauseFor, chatter, strokeFor, touchFor } from '../src/ui/courtside';
import { RATE, STROKE_SOUNDS, recipes, strokeKey, strokeSound, type Samples } from '../src/ui/soundMaker';
import { rng } from './rng';

/** How often the wave changes direction: higher means brighter. */
const brightness = (d: Samples) => { let n = 0; for (let i = 1; i < d.length; i++) if (Math.sign(d[i]!) !== Math.sign(d[i - 1]!)) n++; return n; };
const energy = (d: Samples, a: number, b: number) => d.slice(a * RATE, b * RATE).reduce((e, v) => e + v * v, 0);

describe('courtside sounds', () => {
  it('makes every sound for every venue without a fault', () => {
    for (const venue of VENUES) {
      // The rest are the same everywhere, so only the hall makes them all.
      for (const [key, make] of recipes(venue).filter(([k]) => venue === 'hall' || k === 'place')) {
        const d = make(rng(3));
        let top = 0;
        for (const v of d) { if (!Number.isFinite(v)) throw new Error(`${venue} ${key} is not a number`); top = Math.max(top, Math.abs(v)); }
        expect(top, key).toBeGreaterThan(0.01);
        expect(top, key).toBeLessThanOrEqual(1.0001);
      }
    }
  });

  it('has a stroke sound for every shot, each a knock that starts at once and is soon gone', () => {
    const keys = new Set(recipes('hall').map(([k]) => k));
    for (const shot of Object.keys(SHOTS) as ShotKey[]) expect(keys.has(strokeKey(strokeFor(shot), 'loose', 0))).toBe(true);
    for (const kind of STROKE_SOUNDS) {
      const d = strokeSound(kind, 'clean', rng(5));
      expect(d.findIndex((v) => Math.abs(v) > 0.4) / RATE, kind).toBeLessThan(0.006);
      expect(energy(d, 0.09, 1) / energy(d, 0, 1), kind).toBeLessThan(0.03);
    }
  });

  it('sounds crisper the better the timing', () => {
    expect([touchFor({ q: 0.9, perfect: false, mishit: false }), touchFor({ q: 0.2, perfect: false, mishit: false }), touchFor({ q: 0, perfect: true, mishit: false })]).toEqual(['loose', 'clean', 'perfect']);
    for (const kind of STROKE_SOUNDS) expect(brightness(strokeSound(kind, 'perfect', rng(1))), kind).toBeGreaterThan(brightness(strokeSound(kind, 'loose', rng(1))));
  });

  it('hushes the stands as a rally grows, and cheers longer ones more', () => {
    expect(chatter(false, 9)).toBe(1);
    for (let n = 1; n < 30; n++) expect(chatter(true, n)).toBeLessThanOrEqual(chatter(true, n - 1));
    expect([2, 8, 20].map(applauseFor)).toEqual(['polite', 'warm', 'roar']);
  });
});

describe('match point', () => {
  it('is when the next point could end the match', () => {
    const g = new Game({ points: 11, difficulty: 'standard', lefty: false }, rng(1));
    for (const [p, a, is] of [[0, 0, false], [9, 9, false], [10, 4, true], [4, 10, true], [10, 10, false], [11, 10, true], [14, 14, true]] as const) {
      g.score = { p, a };
      expect(g.matchPoint, `${p}-${a}`).toBe(is);
    }
  });
});
