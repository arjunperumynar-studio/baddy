import { describe, expect, it } from 'vitest';
import { FEATHERS, spacing } from '../src/render/shuttleHome';
import { readHome } from '../src/render/style';
import { HOME_OPTIONS, hintLift } from '../src/ui/home';

describe('scrolling home', () => {
  it('gives every option a feather of its own', () => {
    for (let n = 1; n <= 8; n++) expect((n - 1) * spacing(n), `${n} options`).toBeLessThan(FEATHERS);
    expect(new Set(HOME_OPTIONS.map((o) => o.id)).size).toBe(HOME_OPTIONS.length);
    expect(HOME_OPTIONS[0]!.id).toBe('play');
  });
  it('is the default home', () => expect(readHome()).toBe('shuttle'));
  it('hints by lifting less than half an option, and comes back to rest', () => {
    expect(hintLift(1)).toBe(0);
    expect(hintLift(-0.55)).toBeCloseTo(0.2);
    expect(hintLift(-1.2)).toBe(0);
  });
});
