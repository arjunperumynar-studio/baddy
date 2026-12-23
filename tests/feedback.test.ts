import { describe, expect, it } from 'vitest';
import { Game } from '../src/sim/game';
import { hitPitch, pluck } from '../src/ui/audio';
import { cleanZoom, zoomDistance } from '../src/ui/zoom';
import { rng } from './rng';

const strike = (q: number, perfect = false, mishit = false) => ({ q, perfect, mishit });

describe('string pitch', () => {
  it('climbs from mishit through scrappy and good to perfect', () => {
    const order = [strike(1, false, true), strike(1), strike(0.6), strike(0.3), strike(0), strike(0, true)].map(hitPitch);
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThan(order[i - 1]!);
  });

  it('plucks at the pitch it was asked for, and fades out', () => {
    const rate = 48000;
    for (const f of [185, 330, 587, 880, 1320]) {
      const d = pluck(rate, f, 0.3, 1, rng(4));
      // Strength at a frequency, over the first 0.1 s.
      const mag = (hz: number) => {
        let re = 0, im = 0;
        for (let i = 0; i < 4800; i++) { re += d[i]! * Math.cos((2 * Math.PI * hz * i) / rate); im += d[i]! * Math.sin((2 * Math.PI * hz * i) / rate); }
        return Math.hypot(re, im);
      };
      let best = 0, at = 0;
      for (let hz = f * 0.8; hz < f * 1.25; hz += f * 0.004) if (mag(hz) > best) { best = mag(hz); at = hz; }
      expect(Math.abs(at / f - 1)).toBeLessThan(0.02);
      expect(Math.max(...d.map(Math.abs))).toBeLessThanOrEqual(1.001);
      expect(Math.max(...d.slice(-480).map(Math.abs))).toBeLessThan(0.02);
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
