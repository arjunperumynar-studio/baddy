/**
 * Which animation clip plays each stroke, and when in the clip the racket meets the shuttle.
 * Kept apart from the model so the timing can be tested without a renderer.
 */
import type { SwingKind } from '../sim/game';
import type { ShotKey } from '../sim/shots';

export type Stroke = 'Overhead' | 'Smash' | 'Forehand' | 'Backhand' | 'Lunge' | 'UnderBack' | 'Serve';

/** Clip time of the contact and clip length, seconds. Set by the key poses the clips were made from. */
export const STROKES: Record<Stroke, { contact: number; length: number }> = {
  Overhead: { contact: 0.5, length: 38 / 30 },
  Smash: { contact: 0.8, length: 1.6 },
  Forehand: { contact: 0.5, length: 34 / 30 },
  Backhand: { contact: 0.5, length: 34 / 30 },
  Lunge: { contact: 0.6, length: 1.6 },
  UnderBack: { contact: 0.6, length: 1.6 },
  Serve: { contact: 0.4, length: 32 / 30 },
};

/** How long before the ideal moment the wind-up starts. */
export const PREP = 0.45;
/** How long the wind-up is held for a late swing. */
const LATE = 0.15;

export function strokeFor(kind: SwingKind, shot: ShotKey | null): Stroke {
  if (shot === 'serveLong' || shot === 'serveShort') return 'Serve';
  if (shot === 'jumpSmash') return 'Smash';
  switch (kind) {
    case 'overhead': return 'Overhead';
    case 'forehand': return 'Forehand';
    case 'backhand': return 'Backhand';
    case 'underBack': return 'UnderBack';
    default: return 'Lunge';
  }
}

export interface StrokeInput {
  holding: boolean;
  /** Seconds since the last swing. */
  since: number;
  kind: SwingKind;
  shot: ShotKey | null;
  /** Seconds until the next ideal contact, or null when no stroke is coming up. */
  until: number | null;
  prepKind: SwingKind;
  running: boolean;
}

/** The stroke clip to show and the time in it, or null to stand or run. */
export function strokeAt(s: StrokeInput): { stroke: Stroke; time: number } | null {
  if (s.holding) return { stroke: 'Serve', time: 0 };
  const prepping = s.until !== null && s.until < PREP && s.until > -LATE;
  if (s.since >= 0 && !(prepping && s.since > 0.3)) {
    const stroke = strokeFor(s.kind, s.shot), { contact, length } = STROKES[stroke];
    // The follow-through plays out when standing, and gives way to the run otherwise.
    if (s.since < (s.running ? 0.35 : length - contact)) return { stroke, time: contact + s.since };
  }
  if (prepping) {
    const stroke = strokeFor(s.prepKind, null);
    return { stroke, time: Math.max(0, STROKES[stroke].contact - Math.max(0.05, s.until!)) };
  }
  return null;
}
