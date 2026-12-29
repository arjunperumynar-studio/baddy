import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VENUES } from '../src/render/style';
import { SHOTS, type ShotKey } from '../src/sim/shots';
import { CLIPS, LOOPS } from '../src/ui/clips';
import { applauseFor, chatter, clipsFor, strokeFor, touchFor } from '../src/ui/courtside';

describe('courtside sounds', () => {
  it('has a recording for every clip, and the clips each venue needs', () => {
    const files = readdirSync('public/sounds').filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)).sort();
    expect([...CLIPS].sort()).toEqual(files);
    for (const venue of VENUES) {
      const need = clipsFor(venue);
      expect(need.filter((k) => k.startsWith('place-'))).toEqual([`place-${venue}`]);
      expect(LOOPS[`place-${venue}`]).toBeGreaterThan(5);
      // Three takes of every stroke, loaded before the crowd.
      for (const shot of Object.keys(SHOTS) as ShotKey[]) for (let i = 0; i < 3; i++) expect(need).toContain(`${strokeFor(shot)}-${i}`);
      expect(need.indexOf('ring-0')).toBeLessThan(need.indexOf('murmur'));
      expect(need.indexOf('smash-0')).toBeLessThan(need.indexOf('murmur'));
    }
  });

  it('hears the timing of a shot', () => {
    expect([touchFor({ q: 0.9, perfect: false, mishit: false }), touchFor({ q: 0.2, perfect: false, mishit: false }), touchFor({ q: 0, perfect: true, mishit: false })]).toEqual(['loose', 'clean', 'perfect']);
  });

  it('hushes the stands as a rally grows, and cheers longer ones more', () => {
    expect(chatter(false, 9)).toBe(1);
    for (let n = 1; n < 30; n++) expect(chatter(true, n)).toBeLessThanOrEqual(chatter(true, n - 1));
    expect([2, 8, 20].map(applauseFor)).toEqual(['polite', 'warm', 'roar']);
  });
});
