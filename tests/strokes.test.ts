import { describe, expect, it } from 'vitest';
import { STROKES, strokeAt, strokeFor, type StrokeInput } from '../src/render/strokes';
import { ATHLETES, castFor } from '../src/render/style';

const idle: StrokeInput = { holding: false, since: 99, kind: 'overhead', shot: null, until: null, prepKind: 'overhead', running: false };

describe('stroke clips', () => {
  it('stands or runs when nothing is coming', () => {
    expect(strokeAt(idle)).toBeNull();
    expect(strokeAt({ ...idle, until: 1 })).toBeNull();
  });

  it('is at the contact at the moment of every hit', () => {
    for (const kind of ['overhead', 'forehand', 'backhand', 'under', 'underBack', 'dive'] as const) {
      const at = strokeAt({ ...idle, since: 0, kind })!;
      expect(at.time).toBe(STROKES[at.stroke].contact);
    }
  });

  it('winds up before the ideal moment and never passes contact without a hit', () => {
    const early = strokeAt({ ...idle, until: 0.4, prepKind: 'backhand' })!;
    const late = strokeAt({ ...idle, until: -0.1, prepKind: 'backhand' })!;
    expect(early.stroke).toBe('Backhand');
    expect(late.time).toBeGreaterThan(early.time);
    expect(late.time).toBeLessThan(STROKES.Backhand.contact);
    expect(strokeAt({ ...idle, until: -0.2 })).toBeNull();
  });

  it('serves from the hold, and jumps only for a jump smash', () => {
    expect(strokeAt({ ...idle, holding: true, since: 0.1 })).toEqual({ stroke: 'Serve', time: 0 });
    expect(strokeFor('under', 'serveShort')).toBe('Serve');
    expect(strokeFor('overhead', 'jumpSmash')).toBe('Smash');
    expect(strokeFor('overhead', 'smash')).toBe('Overhead');
  });

  it('drops the follow-through early to run', () => {
    expect(strokeAt({ ...idle, since: 0.5 })).not.toBeNull();
    expect(strokeAt({ ...idle, since: 0.5, running: true })).toBeNull();
  });
});

describe('realistic cast', () => {
  it('gives all four players in a doubles match a different character', () => {
    for (const you of ATHLETES) {
      const cast = castFor(you);
      expect(cast[0]).toBe(you);
      expect(new Set(cast).size).toBe(4);
    }
  });
});
