import { describe, expect, it } from 'vitest';
import { FEATHERS, spacing } from '../src/render/shuttleHome';
import { readHome } from '../src/render/style';
import { above, below, HOME_OPTIONS, hintLift, landing } from '../src/ui/home';

describe('scrolling home', () => {
  it('gives every option a feather of its own', () => {
    for (let n = 1; n <= 8; n++) expect((n - 1) * spacing(n), `${n} options`).toBeLessThan(FEATHERS);
    expect(new Set(HOME_OPTIONS.map((o) => o.id)).size).toBe(HOME_OPTIONS.length);
    expect(HOME_OPTIONS[0]!.id).toBe('play');
  });
  it('is the default home', () => expect(readHome()).toBe('shuttle'));
  it('lands a sideways turn on an option, one further with a flick, never past the ends', () => {
    expect(landing(1.3, 0, 4)).toBe(1);
    expect(landing(1.3, 8, 4)).toBe(2);
    expect(landing(1.7, -8, 4)).toBe(1);
    expect(landing(0.2, -20, 4)).toBe(0);
    expect(landing(4, 20, 4)).toBe(4);
  });
  it('shows two options on each side, further ones further away, smaller and fainter', () => {
    for (const side of [below, above]) {
      expect(side(0)).toEqual([0, 1, 1]);
      for (let d = 1; d <= 3; d++) {
        const [a, b] = [side(d - 1), side(d)];
        expect(Math.abs(b[0])).toBeGreaterThan(Math.abs(a[0])); expect(b[1]).toBeLessThan(a[1]); expect(b[2]).toBeLessThan(a[2]);
      }
      expect(side(2)[2]).toBeGreaterThan(0.3);
      expect(side(3)[2]).toBe(0);
      expect(side(4)).toEqual(side(3));
    }
    expect(below(1)[0]).toBeGreaterThan(0);
    expect(above(1)[0]).toBeLessThan(0);
  });
  it('hints by lifting less than half an option, and comes back to rest', () => {
    expect(hintLift(1)).toBe(0);
    expect(hintLift(-0.55)).toBeCloseTo(0.2);
    expect(hintLift(-1.2)).toBe(0);
  });
});
