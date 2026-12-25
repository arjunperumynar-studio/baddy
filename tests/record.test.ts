import { describe, expect, it } from 'vitest';
import { Game, type GameEvent } from '../src/sim/game';
import { COURT } from '../src/sim/physics';
import type { ShotKey } from '../src/sim/shots';
import { LAST_GAMES, MARKS, SHOT_LIST, Tally, addMatch, emptyRecord, percentages, readRecord, styleOf, summary } from '../src/ui/record';
import { rng } from './rng';

const hit = (slot: number, shot: ShotKey, x = 0, z = -4, perfect = false): GameEvent =>
  ({ type: 'hit', who: slot ? 'a' : 'p', slot, shot, perfect, rush: false, q: 0, mishit: false, landing: { x, y: 0, z } });
const point = (winner: 'p' | 'a'): GameEvent => ({ type: 'point', winner, reason: '' });
const tally = (...events: GameEvent[]) => { const t = new Tally(0); events.forEach((e) => t.see(e)); return t; };

/** Plays whole matches and records them the way the game does. */
function play(games: number, format: 'singles' | 'doubles' = 'singles') {
  let r = emptyRecord();
  const all: { events: GameEvent[]; game: Game }[] = [];
  for (let n = 0; n < games; n++) {
    const game = new Game({ points: 11, difficulty: 'standard', lefty: false, format }, rng(n + 1));
    game.autopilot = true;
    const t = new Tally(game.you), events: GameEvent[] = [];
    for (let i = 0; i < 60 * 60 * 20 && game.mode !== 'over'; i++) {
      game.update(1 / 60);
      for (const e of game.events.splice(0)) { t.see(e); events.push(e); }
    }
    r = addMatch(r, t, game.score.p, game.score.a);
    all.push({ events, game });
  }
  return { r, all };
}

describe('recording a match', () => {
  it('says what became of each shot', () => {
    const t = tally(hit(1, 'serveLong'), hit(0, 'clear', 1, -6), hit(1, 'clear'), hit(0, 'jumpSmash', -2, -4, true), point('p'), hit(0, 'serveShort'), hit(1, 'net'), hit(0, 'net', 0, 0.3), point('a'));
    expect(t.shots.clear).toEqual({ played: 1, won: 0, marks: [{ x: 1, y: 6, fate: 'back' }] });
    // A jump smash is a smash.
    expect(t.shots.smash).toEqual({ played: 1, won: 1, marks: [{ x: -2, y: 4, fate: 'won' }] });
    expect(t.shots.net.marks).toEqual([{ x: 0, y: -0.3, fate: 'missed' }]);
    expect(t).toMatchObject({ hits: 4, perfects: 1, rallies: 2, rallyShots: 7, longestRally: 4 });
  });

  it('gives a point your opponent or partner ended to nobody', () => {
    expect(tally(hit(0, 'drop'), hit(1, 'lift'), point('p')).shots.drop).toMatchObject({ played: 1, won: 0 });
    expect(tally(hit(0, 'drop'), hit(1, 'lift'), hit(2, 'smash'), point('p')).shots.drop).toMatchObject({ played: 1, won: 0 });
  });

  for (const format of ['singles', 'doubles'] as const) it(`agrees with the game's own count over real ${format} matches`, () => {
    const { r, all } = play(4, format);
    const sum = (f: (g: Game) => number) => all.reduce((n, m) => n + f(m.game), 0);
    expect(r.games).toBe(4);
    expect(r.wins).toBe(sum((g) => (g.score.p > g.score.a ? 1 : 0)));
    expect(r.hits).toBe(sum((g) => g.stats.hits));
    expect(r.perfects).toBe(sum((g) => g.stats.perfects));
    expect(r.shots.smash.played).toBe(sum((g) => g.stats.smashes));
    expect(r.longestRally).toBe(Math.max(...all.map((m) => m.game.stats.longestRally)));
    const serves = all.flatMap((m) => m.events).filter((e) => e.type === 'hit' && e.slot === 0 && e.shot.startsWith('serve')).length;
    expect(SHOT_LIST.reduce((n, s) => n + r.shots[s.id].played, 0)).toBe(r.hits - serves);
    const halfW = format === 'doubles' ? COURT.doublesHalfW : COURT.halfW;
    for (const { id } of SHOT_LIST) for (const m of r.shots[id].marks) if (m.fate === 'won') {
      expect(Math.abs(m.x)).toBeLessThanOrEqual(halfW + 0.05);
      expect(m.y).toBeGreaterThan(0);
      expect(m.y).toBeLessThanOrEqual(COURT.halfL + 0.05);
    }
  });
});

describe('the record', () => {
  it('keeps streaks, and only so much history', () => {
    let r = emptyRecord();
    for (const won of [1, 1, 1, 0, 1, 1]) r = addMatch(r, tally(), won ? 11 : 5, won ? 5 : 11);
    expect(r).toMatchObject({ games: 6, wins: 5, streak: 2, bestStreak: 3 });
    const many = tally(...Array.from({ length: 60 }, () => [hit(0, 'drop'), point('p')]).flat());
    for (let i = 0; i < 12; i++) r = addMatch(r, many, 11, 3);
    expect(r.last).toHaveLength(LAST_GAMES);
    expect(r.shots.drop).toMatchObject({ played: 720, won: 720 });
    expect(r.shots.drop.marks).toHaveLength(MARKS);
  });

  it('comes back from storage as it was, and survives damage', () => {
    const { r } = play(2);
    expect(readRecord(JSON.stringify(r))).toEqual(r);
    for (const bad of [null, '', '{', '7', '[]', '{"games":-3,"last":[null,{}],"shots":{"drop":{"played":"x","marks":[null,{"x":1}]}}}']) expect(readRecord(bad)).toEqual(emptyRecord());
  });
});

describe('what the page says', () => {
  it('shares always add up to 100', () => {
    expect(percentages([1, 1, 1])).toEqual([34, 33, 33]);
    expect(percentages([0, 0])).toEqual([0, 0]);
    const next = rng(5);
    for (let i = 0; i < 50; i++) expect(percentages(Array.from({ length: 8 }, () => Math.floor(next() * 90) + 1)).reduce((a, b) => a + b)).toBe(100);
  });

  it('names a style after three games, from the biggest group', () => {
    expect(styleOf({ attack: 45, touch: 30, length: 25 }).name).toBe('Big hitter');
    expect(styleOf({ attack: 27, touch: 45, length: 28 }).name).toBe('Net artist');
    expect(styleOf({ attack: 20, touch: 40, length: 40 }).name).toBe('Net artist');
    expect(styleOf({ attack: 21, touch: 37, length: 42 }).name).toBe('Marathoner');
    expect(styleOf({ attack: 35, touch: 35, length: 30 }).name).toBe('All-rounder');
    expect(summary(play(2).r).style).toBeNull();
    expect(summary(play(3).r).style).not.toBeNull();
  });
});
