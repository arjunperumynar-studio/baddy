import { describe, expect, it } from 'vitest';
import { Game, type GameEvent } from '../src/sim/game';
import { rng } from './rng';

/** A rally where the opponent drops the shuttle short in front of a player standing deep. */
function shortDrop(seed = 1, standZ = 4.0) {
  const g = new Game({ points: 11, difficulty: 'standard', lefty: false }, rng(seed));
  g.dives = true;
  g.server = 'a';
  // Let the opponent serve, then replace the serve with a net shot that lands short in front of us.
  while (g.mode === 'serve') g.update(1 / 120);
  Object.assign(g.P, { x: 0, z: standZ, vx: 0, vz: 0 });
  g.sh.p = { x: 0, y: 1.0, z: -1.2 };
  (g as unknown as { hit: (...a: unknown[]) => boolean }).hit(1, 'net', 0, 0.9, 0, true); // slot 1 is the far-side player in singles
  return g;
}

function run(g: Game, s: number, each?: () => void) {
  const ev: GameEvent[] = [];
  for (let i = 0; i < s * 120; i++) { each?.(); g.update(1 / 120); ev.push(...g.events.splice(0)); }
  return ev;
}

describe('automatic dive', () => {
  it('is off by default for now', () => {
    expect(new Game({ points: 11, difficulty: 'standard', lefty: false }).dives).toBe(false);
  });

  it('dives when the player runs at a low shuttle in front that is out of reach', () => {
    const g = shortDrop();
    let saw = false;
    // A late start: running alone won't get there in time.
    const t0 = g.t;
    const ev = run(g, 2, () => { if (g.diveSpot) saw = true; g.move.z = g.isDiving || g.t - t0 < 0.45 ? 0 : -1; });
    expect(saw).toBe(true);
    const hit = ev.find((e) => e.type === 'hit' && e.who === 'p');
    expect(hit && hit.type === 'hit' && hit.shot).toBe('dive');
    expect(g.P.downUntil).toBeGreaterThan(0);
  });

  it('dives on a swipe at it, aimed by the swipe', () => {
    const g = shortDrop();
    let swiped = false;
    const ev = run(g, 2, () => {
      if (!swiped && g.canDive && !g.ideal && g.diveSpot!.t - g.t < 0.3) { g.swing({ dir: 'up', long: false, aim: 1, power: 0.6 }); swiped = true; }
    });
    expect(swiped).toBe(true);
    expect(ev.some((e) => e.type === 'whiff')).toBe(false);
    expect(ev.some((e) => e.type === 'hit' && e.who === 'p' && e.shot === 'dive')).toBe(true);
  });

  it('never dives backwards', () => {
    const g = shortDrop();
    const ev = run(g, 2, () => { g.move.z = 1; });
    expect(g.P.diveT).toBeLessThan(0);
    expect(ev.some((e) => e.type === 'hit' && e.who === 'p')).toBe(false);
  });

  it('does nothing without a reach for it', () => {
    const g = shortDrop();
    const ev = run(g, 2);
    expect(ev.some((e) => e.type === 'hit' && e.who === 'p')).toBe(false);
    expect(g.P.diveT).toBeLessThan(0);
  });

  it('dive returns mostly get back over: weaker, but rarely into the net', () => {
    let net = 0, n = 0, inside = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const g = shortDrop(seed);
      const t0 = g.t;
      const ev = run(g, 4, () => { g.move.z = g.isDiving || g.t - t0 < 0.45 ? 0 : -1; });
      const i = ev.findIndex((e) => e.type === 'hit' && e.who === 'p' && e.shot === 'dive');
      if (i < 0) continue;
      n++;
      const next = ev.slice(i + 1).find((e) => e.type === 'land' || (e.type === 'hit' && e.who === 'a'));
      if (next && (next.type === 'hit' || (next.type === 'land' && next.inside))) inside++;
      const pt = ev.slice(i + 1).find((e) => e.type === 'point');
      if (pt && pt.type === 'point' && pt.reason === 'Net' && pt.winner === 'a') net++;
    }
    expect(n).toBeGreaterThan(50);
    expect(net).toBeLessThan(n * 0.15);
    expect(inside).toBeGreaterThan(n * 0.8);
  });

  it('a swipe made out of reach still plays a normal stroke if the player runs into reach', () => {
    let normal = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const g = shortDrop(seed, 3.2);
      let swiped = false;
      const ev = run(g, 2, () => {
        g.move.z = -1;
        if (!swiped && g.canDive && !g.ideal) { g.swing({ dir: 'up', long: true, aim: 0, power: 0.6 }); swiped = true; }
      });
      if (swiped && ev.some((e) => e.type === 'hit' && e.who === 'p' && e.shot !== 'dive')) normal++;
    }
    expect(normal).toBeGreaterThan(0);
  });
});
