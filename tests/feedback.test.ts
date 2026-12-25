import { describe, expect, it } from 'vitest';
import { Game } from '../src/sim/game';
import { hitPitch, strikeSound } from '../src/ui/audio';
import { Motion } from '../src/render/motion';
import { cleanZoom, zoomDistance } from '../src/ui/zoom';
import { rng } from './rng';

const strike = (q: number, perfect = false, mishit = false) => ({ q, perfect, mishit });

describe('racket sound', () => {
  it('climbs from mishit through scrappy and good to perfect', () => {
    const order = [strike(1, false, true), strike(1), strike(0.6), strike(0.3), strike(0), strike(0, true)].map(hitPitch);
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThan(order[i - 1]!);
  });

  it('is a knock, not a note: sharp at once and gone within a tenth of a second', () => {
    const rate = 48000;
    for (const pace of ['soft', 'drive', 'smash'] as const) for (const s of [strike(0, true), strike(0.5), strike(1, false, true)]) {
      const d = strikeSound(rate, pace, s, rng(4));
      const energy = (a: number, b: number) => d.slice(a * rate, b * rate).reduce((e, v) => e + v * v, 0);
      expect(d.findIndex((v) => Math.abs(v) > 0.5) / rate).toBeLessThan(0.004);
      expect(energy(0.05, 1) / energy(0, 1)).toBeLessThan(0.03);
      expect(Math.abs(d[d.length - 1]!)).toBeLessThan(0.01);
      expect(d.every((v) => Math.abs(v) <= 1.0001)).toBe(true);
    }
  });
});

describe('zoom', () => {
  it('defaults to 100% and stays on its steps', () => {
    expect(cleanZoom(undefined)).toBe(100);
    expect(cleanZoom(NaN)).toBe(100);
    expect(cleanZoom(500)).toBe(160);
    expect(cleanZoom(10)).toBe(60);
    expect(cleanZoom(114)).toBe(110);
  });

  it('brings the camera closer as the percentage rises', () => {
    expect(zoomDistance(100)).toBe(1);
    expect(zoomDistance(150)).toBeLessThan(1);
  });
});

describe('auto-return to centre', () => {
  /** Serve from the right court, then leave the controls alone; returns how far the player moved. */
  function afterServe(autoCentre: boolean, format: 'singles' | 'doubles', dash = false) {
    const g = new Game({ points: 11, difficulty: 'casual', lefty: false, format, autoCentre }, rng(2));
    g.P.x = 2; g.P.z = 6;
    g.swing({ dir: 'up', long: true, power: 0.6, aim: 0, speed: 1 } as never);
    if (dash) g.dash();
    for (let i = 0; i < 40; i++) g.update(1 / 60);
    return Math.hypot(g.P.x - 2, g.P.z - 6);
  }

  it('walks back when on, stays put when off', () => {
    for (const f of ['singles', 'doubles'] as const) {
      expect(afterServe(true, f)).toBeGreaterThan(0.5);
      expect(afterServe(false, f)).toBe(0);
    }
  });

  it('still dashes back on a double-tap when off', () => {
    expect(afterServe(false, 'singles', true)).toBeGreaterThan(1.5);
  });
});

describe('real movement', () => {
  const run = (at: (t: number) => number, seconds = 1) => {
    const m = new Motion();
    for (let t = 0; t <= seconds; t += 1 / 60) m.update({ x: at(t), z: 0 }, 1 / 60);
    return m;
  };
  it('follows a run, and stops when a wall does', () => {
    expect(run((t) => 5 * t).vx).toBeCloseTo(5, 1);
    expect(Math.abs(run((t) => Math.min(2, 5 * t)).vx)).toBeLessThan(0.01);
  });
  it('ignores the reset between points', () => {
    expect(run((t) => (t < 0.99 ? 0 : 3)).vx).toBe(0);
  });
});

describe('running', () => {
  it('builds up speed and takes a moment to stop', () => {
    const g = new Game({ points: 11, difficulty: 'standard', lefty: false }, rng(2));
    g.mode = 'rally';
    const speeds: number[] = [];
    const go = (x: number, n: number) => { for (let i = 0; i < n; i++) { g.move.x = x; g.update(1 / 60); speeds.push(Math.abs(g.P.vx)); } };
    g.P.x = -2.5;
    go(1, 6);
    expect(speeds[5]!).toBeGreaterThan(1);
    expect(speeds[5]!).toBeLessThan(2.5);
    go(1, 24);
    expect(speeds[29]!).toBeGreaterThan(5.5);
    go(0, 4);
    expect(speeds[33]!).toBeGreaterThan(3);
    go(0, 20);
    expect(speeds[53]!).toBeLessThan(0.1);
  });
});
