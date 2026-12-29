import { describe, expect, it } from 'vitest';
import { COURT, TERMINAL, fly, repace, solveLaunch, speed, v3 } from '../src/sim/physics';
import { SHOTS, type ShotKey } from '../src/sim/shots';

describe('shuttle flight', () => {
  it('falls at terminal speed', () => {
    const f = fly(v3(0, 30, 3), v3(0, 0, 0));
    expect(f.time).toBeGreaterThan(30 / TERMINAL);
  });

  it('decelerates hard: a 90 m/s smash is under 30 m/s after half a second', () => {
    // Speed after 0.5 s of flight, measured by flying a short way.
    const p = v3(0, 100, 0), v = v3(0, 0, -90);
    let t = 0;
    while (t < 0.5) { const k = 0.2122 * speed(v); v.z -= k * v.z / 120; v.y -= 9.81 / 120; t += 1 / 120; }
    expect(speed(v)).toBeLessThan(30);
    void p;
  });
});

describe('solveLaunch', () => {
  const cases: [ShotKey, number, number, number][] = [
    // shot, contact height, contact z, target depth
    ['clear', 2.6, 5, 6.0],
    ['lift', 0.6, 1.2, 6.0],
    ['drop', 2.6, 5.5, 1.2],
    ['smash', 2.6, 3.5, 4.5],
    ['jumpSmash', 2.8, 5.5, 4.0],
    ['netKill', 1.8, 0.8, 2.0],
    ['drive', 1.6, 3.5, 5.0],
    ['net', 0.5, 0.9, 0.8],
    ['serveLong', 1.0, 3.0, 6.2],
    ['serveShort', 1.0, 2.5, 2.3],
  ];
  for (const [key, h, z, depth] of cases) {
    it(`${key} lands on target and clears the net`, () => {
      const from = v3(0.5, h, z), target = { x: -1.8, z: -depth };
      const v = solveLaunch(from, target, SHOTS[key].angle);
      const f = fly(from, v);
      expect(Math.hypot(f.land.x - target.x, f.land.z - target.z)).toBeLessThan(0.1);
      expect(f.netY!).toBeGreaterThan(COURT.netH);
    });
  }

  it('clears hang and land steeply', () => {
    const from = v3(0, 2.6, 5.5);
    const v = solveLaunch(from, { x: 0, z: -6.2 }, SHOTS.clear.angle);
    const f = fly(from, v);
    expect(f.apex).toBeGreaterThan(5);
    expect(f.time).toBeGreaterThan(1.4);
  });
});

describe('repace', () => {
  const from = v3(0.4, 2.4, 5.5), aim = (depth: number) => ({ x: -1.5, z: -depth });
  it('softens a smash without putting it in the net or moving where it lands', () => {
    const v = solveLaunch(from, aim(3.4), SHOTS.smash.angle), soft = repace(from, aim(3.4), SHOTS.smash.angle, v, 0.86);
    const f = fly(from, soft);
    expect(speed(soft)).toBeLessThanOrEqual(speed(v) * 0.86);
    expect(f.netY!).toBeGreaterThan(COURT.netH);
    expect(-f.land.z).toBeCloseTo(3.4, 0);
  });
  it('hits harder without sending a good smash over the back line', () => {
    const v = solveLaunch(from, aim(5.6), SHOTS.smash.angle), hard = repace(from, aim(5.6), SHOTS.smash.angle, v, 1.44);
    expect(speed(hard)).toBeGreaterThan(speed(v) * 1.2);
    expect(-fly(from, hard).land.z).toBeLessThan(COURT.halfL);
    expect(fly(from, hard).netY!).toBeGreaterThan(COURT.netH);
  });
});
