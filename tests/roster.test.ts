import { describe, expect, it } from 'vitest';
import { ATHLETES, castFor } from '../src/render/style';
import { CHARACTERS, character, lineup, statBar } from '../src/ui/roster';
import { Game } from '../src/sim/game';

describe('characters', () => {
  it('trades one stat for another, so nobody is simply better', () => {
    for (const c of CHARACTERS) expect(c.stats.power + c.stats.speed + c.stats.stamina, c.id).toBeCloseTo(3);
    expect(character('cartoon').stats).toEqual({ power: 1, speed: 1, stamina: 1 });
    expect(statBar(1)).toBe(50);
  });
  it('keeps the characters clearly apart from each other', () => {
    const gap = (a: (typeof CHARACTERS)[number], b: (typeof CHARACTERS)[number]) =>
      Math.max(...(['power', 'speed', 'stamina'] as const).map((k) => Math.abs(a.stats[k] - b.stats[k])));
    for (const a of CHARACTERS) for (const b of CHARACTERS) {
      if (a !== b && a.id !== 'cartoon' && b.id !== 'cartoon') expect(gap(a, b), `${a.id} and ${b.id}`).toBeGreaterThanOrEqual(0.1);
    }
  });
  it('gives everyone in the match the stats of the character they look like', () => {
    for (const you of ATHLETES) {
      const crew = castFor(you);
      const doubles = new Game({ points: 11, difficulty: 'standard', lefty: false, format: 'doubles', profiles: lineup(you, true) });
      expect(doubles.players.map((p) => p.stats)).toEqual(crew.map((id) => character(id).stats));
      const singles = new Game({ points: 11, difficulty: 'standard', lefty: false, format: 'singles', profiles: lineup(you, false) });
      expect(singles.players.map((p) => p.stats)).toEqual([character(crew[0]).stats, character(crew[2]).stats]);
    }
  });
});
