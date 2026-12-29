import { describe, expect, it } from 'vitest';
import parts from '../src/render/parts.json';
import { ATHLETES } from '../src/render/style';
import { effectiveStats } from '../src/sim/profile';
import { Game, type GameEvent } from '../src/sim/game';
import { lineup, statBar } from '../src/ui/roster';
import { KINDS, SHOP_ITEMS, WELCOME, change, cleanLocker, earnings, gearFor, newLocker, outfitFor, take, type Worn } from '../src/ui/shop';
import { rng } from './rng';

const plain = newLocker().worn;
const wearing = (over: Partial<Worn>): Worn => ({ ...plain, ...over });

describe('the shop', () => {
  it('starts every kind with a free item that changes nothing', () => {
    for (const [kind] of KINDS) {
      const [first, ...rest] = SHOP_ITEMS[kind];
      expect(first).toMatchObject({ id: 'own', price: 0 });
      expect(first!.points).toBeUndefined();
      for (const i of rest) expect(i.price, i.name).toBeGreaterThan(0);
      expect(new Set(SHOP_ITEMS[kind].map((i) => i.id)).size).toBe(SHOP_ITEMS[kind].length);
    }
    expect(outfitFor(plain)).toEqual({});
    expect(gearFor(plain)).toEqual({});
  });
  it('makes every boost cost something', () => {
    for (const [kind] of KINDS) for (const i of SHOP_ITEMS[kind]) {
      if (!i.points) continue;
      expect(Object.values(i.points).some((v) => v > 0), i.name).toBe(true);
      expect(Object.values(i.points).some((v) => v < 0), i.name).toBe(true);
    }
  });
  it('lets a new player afford a racket or shoes', () => {
    for (const kind of ['racket', 'shoes'] as const) expect(Math.min(...SHOP_ITEMS[kind].slice(1).map((i) => i.price))).toBeLessThanOrEqual(WELCOME);
  });
});

describe('buying and wearing', () => {
  it('takes the coins once, and puts the item on', () => {
    const l = take(newLocker(), 'racket', 'whip');
    expect(l.coins).toBe(WELCOME - 240);
    expect(l.worn.racket).toBe('whip');
    const back = take(take(l, 'racket', 'own'), 'racket', 'whip');
    expect(back.coins).toBe(l.coins);
    expect(back.owned.racket).toEqual(['own', 'whip']);
  });
  it('sells nothing you cannot afford', () => {
    const l = newLocker();
    expect(take(l, 'racket', 'lacquer')).toBe(l);
  });
  it('pays for points, and more for beating a harder opponent', () => {
    expect(earnings(4, false, 'pro')).toBe(20);
    expect(earnings(11, true, 'casual')).toBeLessThan(earnings(11, true, 'standard'));
    expect(earnings(11, true, 'standard')).toBeLessThan(earnings(11, true, 'pro'));
  });
  it('survives a damaged save, and never wears what is not owned', () => {
    for (const bad of [null, 3, 'x', [], { coins: -5 }, { coins: 'lots', owned: 4, worn: null }]) expect(cleanLocker(bad)).toEqual(newLocker());
    const l = cleanLocker({ coins: 12.7, owned: { racket: ['whip', 'gone'] }, worn: { racket: 'hammer', kit: 'plume' } });
    expect(l).toMatchObject({ coins: 12, owned: { racket: ['own', 'whip'] }, worn: { racket: 'own', kit: 'own' } });
  });
});

describe('gear in a match', () => {
  it('gives you, and only you, what the bars show', () => {
    const worn = wearing({ racket: 'hammer', shoes: 'night' }), bare = lineup('tourpro', true), geared = lineup('tourpro', true, gearFor(worn));
    for (const stat of ['power', 'speed', 'stamina', 'timing', 'aim'] as const) {
      const [a, b] = [effectiveStats(bare[0]!)[stat], effectiveStats(geared[0]!)[stat]];
      expect(statBar(b) - statBar(a), stat).toBe(change(worn, stat));
    }
    expect(geared.slice(1)).toEqual(bare.slice(1));
  });
  const game = (worn: Worn) => new Game({ points: 11, difficulty: 'standard', lefty: false, format: 'singles', profiles: lineup('tourpro', false, gearFor(worn)) }, rng(5));
  it('widens or narrows the timing window', () => {
    const own = game(plain), whip = game(wearing({ racket: 'whip' })), hammer = game(wearing({ racket: 'hammer' }));
    for (const w of ['lateWindow', 'perfectWindow'] as const) {
      expect(whip[w]).toBeGreaterThan(own[w] * 1.1);
      expect(hammer[w]).toBeLessThan(own[w] * 0.95);
    }
    expect(whip.earlyWindow()).toBeGreaterThan(own.earlyWindow());
  });
  it('keeps off-centre shots closer to where they were aimed', () => {
    const scatter = (worn: Worn) => {
      let sum = 0;
      for (let i = 0; i < 200; i++) {
        const g = new Game({ points: 11, difficulty: 'standard', lefty: false, format: 'singles', profiles: lineup('tourpro', false, gearFor(worn)) }, rng(i));
        g.sh.p = { x: 0, y: 2.4, z: 4 };
        (g as unknown as { hit: (...a: unknown[]) => void }).hit(0, 'clear', 0, 5.5, 0.5, false, 0);
        const hit = g.events.find((e): e is Extract<GameEvent, { type: 'hit' }> => e.type === 'hit')!;
        sum += Math.abs(hit.landing.x);
      }
      return sum / 200;
    };
    const own = scatter(plain);
    expect(scatter(wearing({ racket: 'sundown' }))).toBeLessThan(own * 0.8);
    expect(scatter(wearing({ racket: 'glacier' }))).toBeGreaterThan(own * 1.1);
  });
});

it('knows the clothes, shoes and racket of every player model', () => {
  for (const id of ATHLETES) for (const need of [1, 2, 5, 7, 8, 9]) expect((parts[id] as number[][]).some(([p]) => p === need), `${id} part ${need}`).toBe(true);
});
