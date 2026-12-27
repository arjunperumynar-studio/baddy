import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FLIGHT, flight, splashHtml } from '../src/ui/splash';
import { SORBET } from '../src/ui/logo';

describe('opening', () => {
  it('starts as the still mark and ends as home', () => {
    expect(flight(0)).toEqual({ gather: 0, travel: 0, word: 1, ground: 1, mark: 1, warm: 0 });
    expect(flight(FLIGHT)).toEqual({ gather: 0, travel: 1, word: 0, ground: 0, mark: 0, warm: 1 });
  });
  it('never jumps from one frame to the next', () => {
    for (let t = 0; t < FLIGHT; t += 1 / 60) {
      const a = flight(t), b = flight(t + 1 / 60);
      // The two quick cross-fades (ground and mark) take about ten frames; what moves or changes colour is slower.
      for (const k of Object.keys(a) as (keyof typeof a)[]) expect(Math.abs(a[k] - b[k]), `${k} at ${t}`).toBeLessThan(k === 'ground' || k === 'mark' ? 0.16 : 0.13);
    }
  });
  it('has the launch screen, the page and the mark agree on the colour and the drawing', () => {
    const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8')) as { background_color: string };
    expect(manifest.background_color).toBe(SORBET.ink);
    expect(readFileSync(new URL('../index.html', import.meta.url), 'utf8')).toContain('<!-- splash -->');
    expect(splashHtml()).toContain('translate(232 272) scale(3.9) rotate(35)');
  });
});
