import { describe, expect, it } from 'vitest';
import { EARLY, Game, LEVELS, TOLERANCE_STEP, type GameEvent } from '../src/sim/game';
import { readSwipe, shotFor } from '../src/sim/shots';
import { rng } from './rng';

function play(seed: number, difficulty: 'casual' | 'standard' | 'pro' = 'standard') {
  const g = new Game({ points: 11, difficulty, lefty: false }, rng(seed));
  g.autopilot = true;
  const events: GameEvent[] = [];
  for (let i = 0; i < 60 * 60 * 20 && g.mode !== 'over'; i++) {
    g.update(1 / 60);
    events.push(...g.events.splice(0));
  }
  return { g, events };
}

describe('a full match, AI against AI', () => {
  it('finishes with a legal score and real rallies', () => {
    const { g, events } = play(7);
    expect(g.mode).toBe('over');
    const { p, a } = g.score;
    const hi = Math.max(p, a), lo = Math.min(p, a);
    expect(hi).toBeGreaterThanOrEqual(11);
    expect(hi - lo >= 2 || hi === 15).toBe(true);
    const points = events.filter((e) => e.type === 'point').length;
    const hits = events.filter((e) => e.type === 'hit').length;
    expect(points).toBe(p + a);
    // Rallies should average several shots, not end on the serve.
    expect(hits / points).toBeGreaterThan(3);
  });

  it('is deterministic for a seed', () => {
    expect(play(3).g.score).toEqual(play(3).g.score);
  });
});

describe('player swing', () => {
  it('hits inside the window and misses outside it', () => {
    const g = new Game({ points: 11, difficulty: 'casual', lefty: false }, rng(1));
    g.server = 'a';
    // Let the AI serve, then step until the ideal moment is close.
    let guard = 0;
    while (!(g.ideal?.locked) && guard++ < 2000) g.update(1 / 120);
    expect(g.ideal).not.toBeNull();
    // Step to the ideal moment.
    while (g.t < g.ideal!.t - 0.005) g.update(1 / 240);
    g.events.length = 0;
    g.swing({ dir: 'up', long: true, aim: 0, power: 0.8 });
    expect(g.events.some((e) => e.type === 'hit' && e.who === 'p')).toBe(true);
  });

  it('gives early swings more room than late ones', () => {
    const at = (offset: number) => {
      const g = new Game({ points: 11, difficulty: 'casual', lefty: false }, rng(1));
      g.server = 'a';
      let guard = 0;
      while (!(g.ideal?.locked) && guard++ < 2000) g.update(1 / 120);
      const w = g.level.window;
      while (g.t < g.ideal!.t + offset * w) g.update(1 / 240);
      g.events.length = 0;
      g.swing({ dir: 'up', long: true, aim: 0, power: 0.8 });
      return g.events.some((e) => e.type === 'hit' && e.who === 'p');
    };
    expect(at(-1.3)).toBe(true);
    expect(at(1.3)).toBe(false);
  });
});

describe('shot tolerance', () => {
  const swingAt = (tolerance: number | undefined, seconds: number, difficulty: 'casual' | 'standard' | 'pro' = 'standard') => {
    const g = new Game({ points: 11, difficulty, lefty: false, tolerance }, rng(1));
    g.server = 'a';
    // Stand where the serve can be reached, and wait for the moment.
    let guard = 0;
    while (!(g.ideal && g.t >= g.ideal.t + seconds) && guard++ < 4000) g.update(1 / 240);
    g.events.length = 0;
    const ideal = g.ideal!.t;
    g.swing({ dir: 'up', long: true, aim: 0, power: 0.8 });
    const soon = g.events.some((e) => e.type === 'hit');
    let hitAt: number | null = null;
    const events = [...g.events];
    for (let i = 0; i < 240 && g.mode === 'rally' && hitAt === null; i++) {
      if (events.some((e) => e.type === 'hit' && e.who === 'p')) hitAt = g.t - ideal;
      else { g.events.length = 0; g.update(1 / 240); events.push(...g.events); }
    }
    const read = events.find((e) => e.type === 'swing');
    return { soon, hitAt, read: read?.type === 'swing' ? read.read : null, events };
  };
  it('is strict at 0, the same as not setting it', () => {
    expect(swingAt(0, -0.2).read!.timing).toBe('miss');
    expect(swingAt(undefined, -0.2).read!.timing).toBe('miss');
    expect(swingAt(0, -0.12).soon).toBe(true);
  });
  it('lets each step in 0.05 s earlier, on every difficulty', () => {
    for (const d of ['casual', 'standard', 'pro'] as const) {
      const edge = LEVELS[d].window * EARLY;
      for (let n = 1; n <= 5; n++) {
        expect(swingAt(n, -(edge + TOLERANCE_STEP * n - 0.015), d).hitAt).not.toBeNull();
        expect(swingAt(n, -(edge + TOLERANCE_STEP * n + 0.015), d).read!.timing).toBe('miss');
      }
    }
  });
  it('holds an extra-early swing until the shuttle is close, and plays it once', () => {
    const r = swingAt(5, -0.3);
    expect(r.soon).toBe(false);
    expect(r.hitAt!).toBeCloseTo(-LEVELS.standard.window * EARLY, 1);
    expect(r.read!.dt).toBeCloseTo(-0.3, 1);
    expect(r.events.filter((e) => e.type === 'swing')).toHaveLength(1);
  });
  it('gives late swings nothing extra', () => {
    expect(swingAt(5, 0.07).soon).toBe(true);
    expect(swingAt(5, 0.11).read!.timing).toBe('miss');
  });
});

describe('reading swipes', () => {
  const stroke = (dx: number, dy: number, ms: number) => [
    { t: 0, x: 500, y: 300 },
    { t: ms / 2, x: 500 + dx / 2, y: 300 + dy / 2 },
    { t: ms, x: 500 + dx, y: 300 + dy },
  ];
  it('reads direction, length and aim', () => {
    const up = readSwipe(stroke(0, -200, 150), 400)!;
    expect(up.dir).toBe('up');
    expect(up.long).toBe(true);
    const drop = readSwipe(stroke(30, -60, 200), 400)!;
    expect(drop.long).toBe(false);
    expect(drop.aim).toBeGreaterThan(0.4);
    const smash = readSwipe(stroke(-80, 200, 90), 400)!;
    expect(smash.dir).toBe('down');
    expect(smash.aim).toBeLessThan(-0.5);
    expect(readSwipe(stroke(3, 2, 50), 400)).toBeNull();
  });
  it('late contact only allows defence', () => {
    const c = { h: 0.6, fromNet: 4, forward: false, facingSmash: false, stamina: 100 };
    expect(shotFor({ dir: 'down', long: false, aim: 0, power: 1 }, c)).toBe('block');
    expect(shotFor({ dir: 'up', long: true, aim: 0, power: 1 }, c)).toBe('lift');
    expect(shotFor({ dir: 'down', long: false, aim: 0, power: 1 }, { ...c, h: 2.5 })).toBe('smash');
    expect(shotFor({ dir: 'up', long: false, aim: 0, power: 0.3 }, { ...c, h: 2.5 })).toBe('drop');
  });
});

describe('game point', () => {
  const at = (points: 11 | 21, p: number, a: number) => {
    const g = new Game({ points, difficulty: 'casual', lefty: false }, rng(1));
    g.score = { p, a };
    return g.gamePoint;
  };
  it('is when one more point wins, by two or at the cap', () => {
    expect(at(11, 9, 9)).toBe(false);
    expect(at(11, 10, 9)).toBe(true);
    expect(at(11, 3, 10)).toBe(true);
    expect(at(11, 10, 10)).toBe(false);
    expect(at(11, 14, 14)).toBe(true);
    expect(at(21, 20, 20)).toBe(false);
  });
  it('is not once the game is won', () => { expect(at(11, 11, 4)).toBe(false); });
});
