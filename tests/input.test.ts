import { describe, expect, it } from 'vitest';
import { DEFAULT_SENSITIVITY, readStick, stickRadius, type Sensitivity } from '../src/ui/input';

const LEVELS: Sensitivity[] = [1, 2, 3, 4, 5];
const UNIT = 390;
const speed = (dx: number, dy: number, l: Sensitivity) => { const m = readStick(dx, dy, l, UNIT); return Math.hypot(m.x, m.y); };

describe('movement sensitivity', () => {
  it('runs faster for the same small drag at each higher level', () => {
    const s = LEVELS.map((l) => speed(15, 0, l));
    for (let i = 1; i < s.length; i++) expect(s[i]).toBeGreaterThan(s[i - 1]!);
  });

  it('tops out at the same speed at every level', () => {
    for (const l of LEVELS) expect(speed(200, 150, l)).toBeCloseTo(1);
  });

  it('ignores a resting thumb at every level', () => {
    for (const l of LEVELS) expect(speed(3, 3, l)).toBe(0);
  });

  it('keeps the original feel by default', () => {
    expect(stickRadius(DEFAULT_SENSITIVITY, UNIT)).toBeCloseTo(UNIT * 0.11);
    expect(speed(UNIT * 0.055, 0, DEFAULT_SENSITIVITY)).toBeCloseTo(0.5);
  });
});
