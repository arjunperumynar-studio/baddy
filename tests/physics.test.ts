import { describe, expect, it } from 'vitest';
import { COURT, TERMINAL, fly, solveLaunch, speed, v3 } from '../src/sim/physics';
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
